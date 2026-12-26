import { afterEach, describe, expect, it, vi } from "vitest";
import { Sessao, criarCliente, type ArmazenamentoSessao } from "@dion/api";
import { abrirArmazemIdb, Fila, type ItemFila } from "@dion/offline";
import { criarEnviar, iniciarSincronizacao } from "./sincronizar";

function cenario(respostas: Array<() => Response | Promise<Response>>) {
  const chamadas: { metodo: string; url: string; chave: string | null; corpo: string }[] = [];
  let n = 0;
  const fetchFn = (async (entrada: Request | string) => {
    const req = typeof entrada === "string" ? new Request(entrada) : entrada;
    chamadas.push({ metodo: req.method, url: new URL(req.url).pathname, chave: req.headers.get("Idempotency-Key"), corpo: await req.clone().text() });
    return respostas[Math.min(n++, respostas.length - 1)]!();
  }) as unknown as typeof fetch;
  const sessao = new Sessao(armazenamentoFalso("r1"), "/api/v1", fetchFn);
  return { chamadas, enviar: criarEnviar(criarCliente(sessao, "http://teste/api/v1", fetchFn)), fetchFn };
}

const item = (o: Partial<ItemFila>): ItemFila => ({ id: 1, tipo: "criar_tarefa", chave: "k1", corpo: { nome: "X", setor_id: "s1" }, criadoEm: 0, ...o });

function armazenamentoFalso(inicial: string | null = null): ArmazenamentoSessao {
  let t = inicial;
  return {
    lerRenovacao: async () => t,
    gravarRenovacao: async (n) => {
      t = n;
    },
    limpar: async () => {
      t = null;
    },
  };
}

function resposta(status: number, corpo?: unknown): Response {
  return new Response(corpo === undefined ? null : JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
}

class RedeFalsa {
  ligada = true;
  ouvintes = new Set<(o: boolean) => void>();
  online() { return this.ligada; }
  aoMudar(fn: (o: boolean) => void) {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }
  mudar(o: boolean) {
    this.ligada = o;
    this.ouvintes.forEach((f) => f(o));
  }
}

async function montarSync(enviar: (i: ItemFila) => Promise<"ok" | "repetir" | { erro: { codigo: string; mensagem: string } }>) {
  const banco = await abrirArmazemIdb(`sync-${crypto.randomUUID()}`);
  const fila = new Fila(banco, enviar, () => crypto.randomUUID());
  const rede = new RedeFalsa();
  const aoEnviar = vi.fn(async (_: { aposReconexao: boolean }) => undefined);
  return { fila, rede, aoEnviar };
}

afterEach(() => vi.useRealTimers());

describe("criarEnviar", () => {
  it("criar_tarefa faz POST /tarefas com a Idempotency-Key do item", async () => {
    const { chamadas, enviar } = cenario([() => resposta(201, { id: "t1" })]);
    expect(await enviar(item({ chave: "chave-a" }))).toBe("ok");
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]).toMatchObject({ metodo: "POST", url: "/api/v1/tarefas", chave: "chave-a" });
    expect(JSON.parse(chamadas[0]!.corpo)).toEqual({ nome: "X", setor_id: "s1" });
  });

  it("marcar_ocorrencia faz PUT na ocorrência com a mesma chave", async () => {
    const { chamadas, enviar } = cenario([() => resposta(200, {})]);
    const r = await enviar(item({ tipo: "marcar_ocorrencia", chave: "chave-b", corpo: { feita: true }, alvo: { tarefaId: "t9", data: "2026-12-24" } }));
    expect(r).toBe("ok");
    expect(chamadas[0]).toMatchObject({ metodo: "PUT", url: "/api/v1/tarefas/t9/ocorrencias/2026-12-24", chave: "chave-b" });
  });

  it("marcar_rotina e desmarcar_rotina fazem PUT e DELETE na marca com a chave", async () => {
    const { chamadas, enviar } = cenario([() => resposta(204)]);
    expect(await enviar(item({ tipo: "marcar_rotina", chave: "c1", corpo: { nome: "Água" }, alvo: { rotinaId: "r1", data: "2026-12-26" } }))).toBe("ok");
    expect(await enviar(item({ tipo: "desmarcar_rotina", chave: "c2", corpo: { nome: "Água" }, alvo: { rotinaId: "r1", data: "2026-12-26" } }))).toBe("ok");
    expect(chamadas.map((c) => [c.metodo, c.url, c.chave, c.corpo])).toEqual([
      ["PUT", "/api/v1/rotinas/r1/marcas/2026-12-26", "c1", ""],
      ["DELETE", "/api/v1/rotinas/r1/marcas/2026-12-26", "c2", ""],
    ]);
  });

  it("422 vira erro do item; 409 idempotencia_em_andamento e 503 viram repetir", async () => {
    const a = cenario([() => resposta(422, { codigo: "setor_arquivado", mensagem: "arq" })]);
    expect(await a.enviar(item({}))).toEqual({ erro: { codigo: "setor_arquivado", mensagem: "arq" } });
    const b = cenario([() => resposta(409, { codigo: "idempotencia_em_andamento", mensagem: "x" })]);
    expect(await b.enviar(item({}))).toBe("repetir");
    const c = cenario([() => resposta(503, { codigo: "sessao_indisponivel", mensagem: "x" })]);
    expect(await c.enviar(item({}))).toBe("repetir");
  });

  it("401 (resposta ou ErroApi) é repetir, não erro permanente", async () => {
    const a = cenario([() => resposta(401, { codigo: "nao_autenticado", mensagem: "x" })]);
    expect(await a.enviar(item({}))).toBe("repetir");
    const b = cenario([() => resposta(401, { codigo: "nao_autenticado", mensagem: "x" }), () => resposta(200, { acesso: "n", renovacao: "r2" }), () => resposta(401, { codigo: "nao_autenticado", mensagem: "x" })]);
    expect(await b.enviar(item({}))).toBe("repetir");
  });

  it("Integração: Fila + criarEnviar, 2 itens -> 2 POSTs, cada um com sua chave", async () => {
    const { chamadas, enviar } = cenario([() => resposta(201, { id: "t" })]);
    const fila = new Fila(await abrirArmazemIdb(`int-${crypto.randomUUID()}`), enviar, () => crypto.randomUUID());
    const a = await fila.adicionar("criar_tarefa", { nome: "A" });
    const b = await fila.adicionar("criar_tarefa", { nome: "B" });
    expect(await fila.esvaziar()).toEqual({ enviados: 2, comErro: 0, adiados: 0 });
    expect(chamadas.map((c) => c.chave)).toEqual([a.chave, b.chave]);
    expect(chamadas.map((c) => c.metodo)).toEqual(["POST", "POST"]);
  });

  it("MesmaChaveNoReenvio: erro de rede e depois 201 usam a mesma Idempotency-Key", async () => {
    const { chamadas, enviar } = cenario([
      () => {
        throw new TypeError("falha de rede");
      },
      () => resposta(201, { id: "t1" }),
    ]);
    const it1 = item({ chave: "estavel" });
    expect(await enviar(it1)).toBe("repetir");
    expect(await enviar(it1)).toBe("ok");
    expect(chamadas.map((c) => c.chave)).toEqual(["estavel", "estavel"]);
  });
});

describe("iniciarSincronizacao", () => {
  it("emCurso espera o esvaziar em andamento", async () => {
    let liberar!: () => void;
    const enviar = vi.fn(() => new Promise<"ok">((r) => (liberar = () => r("ok"))));
    const { fila, rede, aoEnviar } = await montarSync(enviar);
    await fila.adicionar("criar_tarefa", { nome: "A" });
    const sync = iniciarSincronizacao({ fila, rede: rede as never, aoEnviar });
    await vi.waitFor(() => expect(enviar).toHaveBeenCalled());
    let resolvido = false;
    void sync.emCurso().then(() => (resolvido = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(resolvido).toBe(false);
    liberar();
    await vi.waitFor(() => expect(resolvido).toBe(true));
    sync.parar();
  });

  it("ReconectarEsvazia: 2 itens, rede volta -> 2 envios, fila vazia, aoEnviar chamado depois do envio", async () => {
    const ordem: string[] = [];
    const enviar = vi.fn(async () => {
      ordem.push("envio");
      return "ok" as const;
    });
    const { fila, rede, aoEnviar } = await montarSync(enviar);
    aoEnviar.mockImplementation(async () => void ordem.push("invalidar"));
    rede.ligada = false;
    await fila.adicionar("criar_tarefa", { nome: "A" });
    await fila.adicionar("criar_tarefa", { nome: "B" });
    const sync = iniciarSincronizacao({ fila, rede: rede as never, aoEnviar });
    rede.mudar(true);
    await vi.waitFor(() => expect(aoEnviar).toHaveBeenCalled());
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(await fila.listar()).toEqual([]);
    expect(ordem.indexOf("invalidar")).toBeGreaterThan(ordem.lastIndexOf("envio"));
    expect(aoEnviar).toHaveBeenCalledWith({ aposReconexao: true });
    sync.parar();
  });

  it("na abertura envia o que há; sem itens enviados não invalida", async () => {
    const enviar = vi.fn(async () => "ok" as const);
    const { fila, rede, aoEnviar } = await montarSync(enviar);
    const sync = iniciarSincronizacao({ fila, rede: rede as never, aoEnviar });
    await new Promise((r) => setTimeout(r, 20));
    expect(enviar).not.toHaveBeenCalled();
    expect(aoEnviar).not.toHaveBeenCalled();
    sync.parar();
  });

  it("a cada 60 s esvazia se houver itens; não roda offline; para ao cancelar", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const enviar = vi.fn(async () => "repetir" as const);
    const { fila, rede, aoEnviar } = await montarSync(enviar);
    await fila.adicionar("criar_tarefa", { nome: "A" });
    const sync = iniciarSincronizacao({ fila, rede: rede as never, aoEnviar });
    await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(60_000);
    await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(2));
    rede.ligada = false;
    rede.mudar(false);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
    rede.mudar(true);
    await vi.waitFor(() => expect(enviar).toHaveBeenCalledTimes(3));
    expect(vi.getTimerCount()).toBe(1);
    sync.parar();
    expect(vi.getTimerCount()).toBe(0);
  });
});
