import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import { ErroApi } from "@dion/api";
import { abrirBanco } from "./cache";
import { Fila, mapearErro, mapearResposta, type ItemFila } from "./fila";

let n = 0;
const novoBanco = () => abrirBanco(`t-fila-${n++}`);

describe("Fila", () => {
  it("FilaChaveInformada: adicionar com chave reaproveita a chave dada", async () => {
    const f = new Fila(await abrirBanco(`t-${crypto.randomUUID()}`), async () => "ok");
    const i = await f.adicionar("criar_tarefa", { nome: "a" }, undefined, "chave-1");
    expect(i.chave).toBe("chave-1");
    expect((await f.listar())[0]!.chave).toBe("chave-1");
  });

  it("FilaOrdemEChave", async () => {
    const enviar = vi.fn(async (_i: ItemFila) => "repetir" as const);
    const f = new Fila(await novoBanco(), enviar);
    const a = await f.adicionar("criar_tarefa", { nome: "a" });
    const b = await f.adicionar("criar_tarefa", { nome: "b" });
    expect((await f.listar()).map((i) => i.id)).toEqual([a.id, b.id]);
    expect(a.chave).not.toBe(b.chave);
    await f.esvaziar();
    await f.esvaziar();
    const chaves = enviar.mock.calls.filter((c) => c[0].id === a.id).map((c) => c[0].chave);
    expect(chaves).toEqual([a.chave, a.chave]);
  });

  it("FilaRejeicaoNaoBloqueia", async () => {
    const enviar = vi.fn(async (i: ItemFila) =>
      (i.corpo as { n: number }).n === 2
        ? { erro: { codigo: "setor_arquivado", mensagem: "x" } }
        : ("ok" as const),
    );
    const f = new Fila(await novoBanco(), enviar);
    for (const k of [1, 2, 3]) await f.adicionar("criar_tarefa", { n: k });
    expect(await f.esvaziar()).toEqual({ enviados: 2, comErro: 1, adiados: 0 });
    const resto = await f.listar();
    expect(resto).toHaveLength(1);
    expect(resto[0]!.erro?.codigo).toBe("setor_arquivado");
    await f.esvaziar();
    expect(enviar).toHaveBeenCalledTimes(3);
  });

  it("FilaReenviarELimparErro", async () => {
    let falha = true;
    const enviar = vi.fn(async () => (falha ? { erro: { codigo: "e", mensagem: "m" } } : ("ok" as const)));
    const f = new Fila(await novoBanco(), enviar);
    const i = await f.adicionar("criar_tarefa", {});
    await f.esvaziar();
    falha = false;
    await f.reenviar(i.id);
    expect((await f.listar())[0]!.erro).toBeUndefined();
    expect(await f.esvaziar()).toEqual({ enviados: 1, comErro: 0, adiados: 0 });
    expect(await f.listar()).toHaveLength(0);
  });

  it("FilaDescartar", async () => {
    const f = new Fila(await novoBanco(), async () => "ok");
    const i = await f.adicionar("marcar_ocorrencia", {}, { tarefaId: "t", data: "2026-12-24" });
    await f.descartar(i.id);
    expect(await f.listar()).toHaveLength(0);
  });

  it("FilaRepetir", async () => {
    const respostas: Array<"repetir" | "ok"> = ["repetir", "ok"];
    const chaves: string[] = [];
    const f = new Fila(await novoBanco(), async (i) => {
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
    const enviar = vi.fn(async () => "ok" as const);
    const f = new Fila(await novoBanco(), enviar);
    await f.adicionar("criar_tarefa", {});
    await f.adicionar("criar_tarefa", {});
    await Promise.all([f.esvaziar(), f.esvaziar()]);
    expect(enviar).toHaveBeenCalledTimes(2);
  });

  it("FilaAoMudar", async () => {
    const f = new Fila(await novoBanco(), async () => "ok");
    const fn = vi.fn();
    const sair = f.aoMudar(fn);
    await f.adicionar("criar_tarefa", {});
    expect(fn).toHaveBeenCalled();
    fn.mockClear();
    sair();
    await f.adicionar("criar_tarefa", {});
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("Fila robustez", () => {
  it("FilaExcecaoNaoAborta", async () => {
    const enviar = vi.fn(async (i: ItemFila) => {
      if ((i.corpo as { n: number }).n === 1) throw new TypeError("rede");
      return "ok" as const;
    });
    const f = new Fila(await novoBanco(), enviar);
    await f.adicionar("criar_tarefa", { n: 1 });
    await f.adicionar("criar_tarefa", { n: 2 });
    const mudou = vi.fn();
    f.aoMudar(mudou);
    expect(await f.esvaziar()).toEqual({ enviados: 1, comErro: 0, adiados: 1 });
    expect(mudou).toHaveBeenCalled();
    expect(await f.listar()).toHaveLength(1);
  });

  it("FilaDescartarEmVoo", async () => {
    let f!: Fila;
    const enviar = vi.fn(async (i: ItemFila) => {
      await f.descartar(i.id);
      return { erro: { codigo: "x", mensagem: "m" } };
    });
    f = new Fila(await novoBanco(), enviar);
    await f.adicionar("criar_tarefa", {});
    await f.esvaziar();
    expect(await f.listar()).toHaveLength(0);
  });

  it("FilaDescartarNaoAlcancado", async () => {
    let f!: Fila;
    let segundo = 0;
    const enviar = vi.fn(async (i: ItemFila) => {
      if (i.id === 1) await f.descartar(segundo);
      return "ok" as const;
    });
    f = new Fila(await novoBanco(), enviar);
    await f.adicionar("criar_tarefa", {});
    segundo = (await f.adicionar("criar_tarefa", {})).id;
    await f.esvaziar();
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("FilaAdicionadoDuranteEnvio", async () => {
    let f!: Fila;
    let primeira = true;
    const enviar = vi.fn(async () => {
      if (primeira) {
        primeira = false;
        await f.adicionar("criar_tarefa", { n: 2 });
      }
      return "ok" as const;
    });
    f = new Fila(await novoBanco(), enviar);
    await f.adicionar("criar_tarefa", { n: 1 });
    expect(await f.esvaziar()).toEqual({ enviados: 2, comErro: 0, adiados: 0 });
    expect(enviar).toHaveBeenCalledTimes(2);
  });
});

describe("mapearResposta", () => {
  it("MapearResposta", () => {
    expect(mapearResposta(200, {})).toBe("ok");
    expect(mapearResposta(201, {})).toBe("ok");
    expect(mapearResposta(409, { codigo: "idempotencia_em_andamento" })).toBe("repetir");
    expect(mapearResposta(500, {})).toBe("repetir");
    expect(mapearResposta(503, { codigo: "sessao_indisponivel" })).toBe("repetir");
    expect(mapearResposta(422, { codigo: "setor_arquivado", mensagem: "arquivado" })).toEqual({
      erro: { codigo: "setor_arquivado", mensagem: "arquivado" },
    });
    expect(mapearResposta(409, { codigo: "outro" })).toEqual({
      erro: { codigo: "outro", mensagem: "" },
    });
    expect(mapearResposta(401, null)).toEqual({ erro: { codigo: "desconhecido", mensagem: "" } });
  });

  it("MapearRespostaTransitorios", () => {
    for (const status of [408, 425, 429]) expect(mapearResposta(status, {})).toBe("repetir");
  });

  it("MapearErro", () => {
    expect(mapearErro(new TypeError("Failed to fetch"))).toBe("repetir");
    expect(mapearErro(new ErroApi(503, "sessao_indisponivel", "m"))).toBe("repetir");
    expect(mapearErro(new ErroApi(422, "setor_arquivado", "m"))).toEqual({
      erro: { codigo: "setor_arquivado", mensagem: "m" },
    });
  });
});
