import type { Armazem } from "./armazem";
import { Cache } from "./cache";
import { Fila, type ItemFila, type ResultadoEnvio } from "./fila";

declare const describe: (nome: string, fn: () => void) => void;
declare const it: (nome: string, fn: () => Promise<void> | void) => void;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const expect: (valor: unknown) => any;

function espiao<A extends unknown[], R>(impl: (...a: A) => R) {
  const chamadas: A[] = [];
  const fn = (...a: A): R => {
    chamadas.push(a);
    return impl(...a);
  };
  return Object.assign(fn, { chamadas });
}

const uuid = () => globalThis.crypto.randomUUID();

export function testarArmazem(nome: string, criar: () => Promise<Armazem>) {
  const novaFila = async (enviar: (i: ItemFila) => Promise<ResultadoEnvio>) => new Fila(await criar(), enviar, uuid);

  describe(`Cache (${nome})`, () => {
    it("CacheIdaVolta", async () => {
      const c = new Cache(await criar());
      expect(await c.ler("hoje")).toBeNull();
      const antes = Date.now();
      await c.gravar("hoje", { n: 1 });
      const r = await c.ler<{ n: number }>("hoje");
      expect(r?.valor).toEqual({ n: 1 });
      expect(r!.gravadoEm).toBeGreaterThanOrEqual(antes);
      await c.limparTudo();
      expect(await c.ler("hoje")).toBeNull();
    });

    it("CacheEpocaDescartaGravacaoAntiga", async () => {
      const c = new Cache(await criar());
      const e = c.epoca();
      await c.limparTudo();
      expect(c.epoca()).toBe(e + 1);
      await c.gravar("hoje", 1, e);
      expect(await c.ler("hoje")).toBeNull();
      await c.gravar("hoje", 2, c.epoca());
      expect((await c.ler("hoje"))?.valor).toBe(2);
    });
  });

  describe(`Fila (${nome})`, () => {
    it("FilaChaveInformada: adicionar com chave reaproveita a chave dada", async () => {
      const f = await novaFila(async () => "ok");
      const i = await f.adicionar("criar_tarefa", { nome: "a" }, undefined, "chave-1");
      expect(i.chave).toBe("chave-1");
      expect((await f.listar())[0]!.chave).toBe("chave-1");
    });

    it("FilaOrdemEChave", async () => {
      const enviar = espiao(async (_i: ItemFila) => "repetir" as const);
      const f = await novaFila(enviar);
      const a = await f.adicionar("criar_tarefa", { nome: "a" });
      const b = await f.adicionar("criar_tarefa", { nome: "b" });
      expect((await f.listar()).map((i) => i.id)).toEqual([a.id, b.id]);
      expect(a.chave).not.toBe(b.chave);
      await f.esvaziar();
      await f.esvaziar();
      const chaves = enviar.chamadas.filter((c) => c[0].id === a.id).map((c) => c[0].chave);
      expect(chaves).toEqual([a.chave, a.chave]);
    });

    it("FilaIdsMonotonicos", async () => {
      const f = await novaFila(async () => "ok");
      const a = await f.adicionar("criar_tarefa", {});
      const b = await f.adicionar("criar_tarefa", {});
      await f.descartar(b.id);
      const c = await f.adicionar("criar_tarefa", {});
      expect(b.id).toBeGreaterThan(a.id);
      expect(c.id).toBeGreaterThan(b.id);
    });

    it("FilaRejeicaoNaoBloqueia", async () => {
      const enviar = espiao(async (i: ItemFila): Promise<ResultadoEnvio> =>
        (i.corpo as { n: number }).n === 2 ? { erro: { codigo: "setor_arquivado", mensagem: "x" } } : "ok",
      );
      const f = await novaFila(enviar);
      for (const k of [1, 2, 3]) await f.adicionar("criar_tarefa", { n: k });
      expect(await f.esvaziar()).toEqual({ enviados: 2, comErro: 1, adiados: 0 });
      const resto = await f.listar();
      expect(resto).toHaveLength(1);
      expect(resto[0]!.erro?.codigo).toBe("setor_arquivado");
      await f.esvaziar();
      expect(enviar.chamadas).toHaveLength(3);
    });

    it("FilaReenviarELimparErro", async () => {
      let falha = true;
      const f = await novaFila(async () => (falha ? { erro: { codigo: "e", mensagem: "m" } } : "ok"));
      const i = await f.adicionar("criar_tarefa", {});
      await f.esvaziar();
      falha = false;
      await f.reenviar(i.id);
      expect((await f.listar())[0]!.erro).toBeUndefined();
      expect(await f.esvaziar()).toEqual({ enviados: 1, comErro: 0, adiados: 0 });
      expect(await f.listar()).toHaveLength(0);
    });

    it("FilaDescartar", async () => {
      const f = await novaFila(async () => "ok");
      const i = await f.adicionar("marcar_ocorrencia", {}, { tarefaId: "t", data: "2026-12-24" });
      await f.descartar(i.id);
      expect(await f.listar()).toHaveLength(0);
    });

    it("FilaLimparTudo", async () => {
      const f = await novaFila(async () => "ok");
      await f.adicionar("criar_tarefa", {});
      await f.adicionar("criar_tarefa", {});
      await f.limparTudo();
      expect(await f.listar()).toHaveLength(0);
    });

    it("FilaRepetir", async () => {
      const respostas: Array<"repetir" | "ok"> = ["repetir", "ok"];
      const chaves: string[] = [];
      const f = await novaFila(async (i) => {
        chaves.push(i.chave);
        return respostas.shift()!;
      });
      await f.adicionar("criar_tarefa", {});
      expect(await f.esvaziar()).toEqual({ enviados: 0, comErro: 0, adiados: 1 });
      const [item] = await f.listar();
      expect(item!.erro).toBeUndefined();
      expect(await f.esvaziar()).toEqual({ enviados: 1, comErro: 0, adiados: 0 });
      expect(chaves[0]).toBe(chaves[1]);
    });

    it("FilaSemConcorrencia", async () => {
      const enviar = espiao(async (_i: ItemFila) => "ok" as const);
      const f = await novaFila(enviar);
      await f.adicionar("criar_tarefa", {});
      await f.adicionar("criar_tarefa", {});
      await Promise.all([f.esvaziar(), f.esvaziar()]);
      expect(enviar.chamadas).toHaveLength(2);
    });

    it("FilaAoMudar", async () => {
      const f = await novaFila(async () => "ok");
      const fn = espiao(() => undefined);
      const sair = f.aoMudar(fn);
      await f.adicionar("criar_tarefa", {});
      expect(fn.chamadas.length).toBeGreaterThan(0);
      fn.chamadas.length = 0;
      sair();
      await f.adicionar("criar_tarefa", {});
      expect(fn.chamadas).toHaveLength(0);
    });
  });

  describe(`Fila robustez (${nome})`, () => {
    it("FilaExcecaoNaoAborta", async () => {
      const f = await novaFila(async (i) => {
        if ((i.corpo as { n: number }).n === 1) throw new TypeError("rede");
        return "ok";
      });
      await f.adicionar("criar_tarefa", { n: 1 });
      await f.adicionar("criar_tarefa", { n: 2 });
      const mudou = espiao(() => undefined);
      f.aoMudar(mudou);
      expect(await f.esvaziar()).toEqual({ enviados: 1, comErro: 0, adiados: 1 });
      expect(mudou.chamadas.length).toBeGreaterThan(0);
      expect(await f.listar()).toHaveLength(1);
    });

    it("FilaDescartarEmVoo", async () => {
      let f!: Fila;
      f = await novaFila(async (i) => {
        await f.descartar(i.id);
        return { erro: { codigo: "x", mensagem: "m" } };
      });
      await f.adicionar("criar_tarefa", {});
      await f.esvaziar();
      expect(await f.listar()).toHaveLength(0);
    });

    it("FilaDescartarNaoAlcancado", async () => {
      let f!: Fila;
      let primeiro = 0;
      let segundo = 0;
      const enviar = espiao(async (i: ItemFila) => {
        if (i.id === primeiro) await f.descartar(segundo);
        return "ok" as const;
      });
      f = await novaFila(enviar);
      primeiro = (await f.adicionar("criar_tarefa", {})).id;
      segundo = (await f.adicionar("criar_tarefa", {})).id;
      await f.esvaziar();
      expect(enviar.chamadas).toHaveLength(1);
    });

    it("FilaAdicionadoDuranteEnvio", async () => {
      let f!: Fila;
      let primeira = true;
      const enviar = espiao(async () => {
        if (primeira) {
          primeira = false;
          await f.adicionar("criar_tarefa", { n: 2 });
        }
        return "ok" as const;
      });
      f = await novaFila(enviar);
      await f.adicionar("criar_tarefa", { n: 1 });
      expect(await f.esvaziar()).toEqual({ enviados: 2, comErro: 0, adiados: 0 });
      expect(enviar.chamadas).toHaveLength(2);
    });
  });
}
