import { QueryClient } from "@tanstack/react-query";
import { Sessao, criarCliente } from "@dion/api";
import { Cache, Fila, type FonteRede, type ItemFila, type ResultadoEnvio } from "@dion/offline";
import { abrirArmazemSqlite } from "./adaptadores/sqlite";
import { iniciarSincronizacaoDion } from "./sincronizacao";

class RedeFalsa implements FonteRede {
  private ouvintes = new Set<(o: boolean) => void>();
  constructor(public estado: boolean) {}
  online() {
    return this.estado;
  }
  aoMudar(fn: (o: boolean) => void) {
    this.ouvintes.add(fn);
    return () => void this.ouvintes.delete(fn);
  }
  mudar(o: boolean) {
    this.estado = o;
    this.ouvintes.forEach((f) => f(o));
  }
}

const json = (status: number, corpo: unknown) => Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

async function montar(dono: string | null, eu: string, online = true) {
  globalThis.fetch = jest.fn((e: Request | string) => {
    const url = typeof e === "string" ? e : e.url;
    if (url.endsWith("/eu")) return json(200, { id: eu, email: "x@y.com" });
    return json(404, {});
  }) as unknown as typeof fetch;
  const armazem = await abrirArmazemSqlite(`t-${Math.random()}`);
  const sessao = new Sessao({ lerRenovacao: async () => null, gravarRenovacao: async () => undefined, limpar: async () => undefined }, "https://d/api/v1");
  const cliente = criarCliente(sessao, "https://d/api/v1");
  const cache = new Cache(armazem);
  const enviados: ItemFila[] = [];
  const enviar = jest.fn(async (i: ItemFila): Promise<ResultadoEnvio> => {
    enviados.push(i);
    return "ok";
  });
  const fila = new Fila(armazem, enviar, () => `k-${Math.random()}`);
  if (dono) await cache.gravar("dono", dono);
  await fila.adicionar("criar_tarefa", { nome: "de A" });
  const rede = new RedeFalsa(online);
  const queryClient = new QueryClient();
  const invalidar = jest.spyOn(queryClient, "invalidateQueries");
  let ativar: () => void = () => undefined;
  const sinc = iniciarSincronizacaoDion({ cliente, cache, fila, rede, queryClient, aoAtivar: (fn) => ((ativar = fn), () => undefined) });
  return { sinc, fila, cache, enviar, rede, invalidar, ativar: () => ativar() };
}

const esperar = async (cond: () => Promise<boolean> | boolean) => {
  for (let i = 0; i < 100; i++) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error("condição não atingida");
};

afterEach(() => jest.restoreAllMocks());

describe("sincronização", () => {
  it("DonoDiferente: fila de A e login como B → fila vazia e nada enviado", async () => {
    const m = await montar("A", "B");
    await esperar(async () => (await m.cache.ler<string>("dono"))?.valor === "B");
    expect(await m.fila.listar()).toEqual([]);
    expect(m.enviar).not.toHaveBeenCalled();
    m.sinc.parar();
  });

  it("mesmo dono: esvazia a fila ao iniciar online", async () => {
    const m = await montar("A", "A");
    await esperar(async () => (await m.fila.listar()).length === 0);
    expect(m.enviar).toHaveBeenCalledTimes(1);
    m.sinc.parar();
  });

  it("ReconectarEsvazia: offline guarda; ao reconectar envia e invalida depois", async () => {
    const m = await montar("A", "A", false);
    await new Promise((r) => setTimeout(r, 30));
    expect(m.enviar).not.toHaveBeenCalled();
    m.rede.mudar(true);
    await esperar(() => m.invalidar.mock.calls.length > 0);
    expect(m.enviar).toHaveBeenCalledTimes(1);
    expect(m.enviar.mock.invocationCallOrder[0]!).toBeLessThan(m.invalidar.mock.invocationCallOrder[0]!);
    expect(m.invalidar.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0])).toContain("hoje");
    m.sinc.parar();
  });

  it("AppState ativo esvazia a fila", async () => {
    const m = await montar("A", "A");
    await esperar(async () => (await m.fila.listar()).length === 0);
    await m.fila.adicionar("criar_tarefa", { nome: "outra" });
    m.ativar();
    await esperar(() => m.enviar.mock.calls.length === 2);
    m.sinc.parar();
  });

  it("garantirDono falhou: tenta de novo na reconexão", async () => {
    const m = await montar("A", "A");
    m.sinc.parar();
    globalThis.fetch = jest.fn(() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;
    const armazem = await abrirArmazemSqlite(`t-${Math.random()}`);
    const cache = new Cache(armazem);
    await cache.gravar("dono", "A");
    const enviar = jest.fn(async (): Promise<ResultadoEnvio> => "ok");
    const fila = new Fila(armazem, enviar, () => "k");
    await fila.adicionar("criar_tarefa", { nome: "x" });
    const rede = new RedeFalsa(true);
    const sessao = new Sessao({ lerRenovacao: async () => null, gravarRenovacao: async () => undefined, limpar: async () => undefined }, "https://d/api/v1");
    const sinc = iniciarSincronizacaoDion({ cliente: criarCliente(sessao, "https://d/api/v1"), cache, fila, rede, queryClient: new QueryClient(), aoAtivar: () => () => undefined });
    await new Promise((r) => setTimeout(r, 30));
    expect(enviar).not.toHaveBeenCalled();
    globalThis.fetch = jest.fn(() => json(200, { id: "A", email: "a@b.com" })) as unknown as typeof fetch;
    rede.mudar(true);
    await esperar(() => enviar.mock.calls.length === 1);
    sinc.parar();
  });

  it("logout durante garantirDono: não regrava o dono depois de limpar o cache", async () => {
    let soltar: () => void = () => undefined;
    globalThis.fetch = jest.fn(
      () => new Promise<Response>((r) => (soltar = () => r(new Response(JSON.stringify({ id: "B", email: "b@c.com" }), { status: 200, headers: { "content-type": "application/json" } })))),
    ) as unknown as typeof fetch;
    const armazem = await abrirArmazemSqlite(`t-${Math.random()}`);
    const cache = new Cache(armazem);
    const enviar = jest.fn(async (): Promise<ResultadoEnvio> => "ok");
    const fila = new Fila(armazem, enviar, () => "k");
    const sessao = new Sessao({ lerRenovacao: async () => null, gravarRenovacao: async () => undefined, limpar: async () => undefined }, "https://d/api/v1");
    const sinc = iniciarSincronizacaoDion({ cliente: criarCliente(sessao, "https://d/api/v1"), cache, fila, rede: new RedeFalsa(true), queryClient: new QueryClient(), aoAtivar: () => () => undefined });
    await esperar(() => (globalThis.fetch as jest.Mock).mock.calls.length === 1);
    sinc.parar();
    await cache.limparTudo();
    soltar();
    await new Promise((r) => setTimeout(r, 30));
    expect(await cache.ler("dono")).toBeFalsy();
  });
});
