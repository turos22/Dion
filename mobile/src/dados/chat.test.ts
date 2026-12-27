import { ErroApi } from "@dion/api";
import { enviarMensagem } from "./chat";

const sse = (texto: string, status = 200) =>
  new Response(texto, { status, headers: { "content-type": status === 200 ? "text/event-stream" : "application/json" } });

function deps(renovar = "ok") {
  let token = "a0";
  return {
    baseUrl: "https://dion.exemplo.com/api/v1",
    sessao: { acesso: () => token, renovar: jest.fn(async () => { token = "a1"; return renovar; }) },
  };
}

describe("enviarMensagem", () => {
  it("transmite texto e proposta e termina no fim", async () => {
    const fetchFn = jest.fn(async () =>
      sse('event: texto\ndata: {"texto":"Oi "}\n\nevent: proposta\ndata: {"id":"p1","nome":"Pão"}\n\nevent: texto\ndata: {"texto":"pronto"}\n\nevent: fim\ndata: {}\n\n'),
    );
    const textos: string[] = [];
    const propostas: string[] = [];
    await enviarMensagem(deps(), "c1", "oi", { aoTexto: (t) => textos.push(t), aoProposta: (p) => propostas.push(p.id) }, fetchFn);
    expect(textos.join("")).toBe("Oi pronto");
    expect(propostas).toEqual(["p1"]);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }];
    expect(url).toBe("https://dion.exemplo.com/api/v1/chat/conversas/c1/mensagens");
    expect(init.headers.Authorization).toBe("Bearer a0");
    expect(JSON.parse(init.body)).toEqual({ texto: "oi" });
  });

  it("renova a sessão no 401 e repete", async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValueOnce(sse('{"codigo":"nao_autenticado","mensagem":"x"}', 401))
      .mockResolvedValueOnce(sse("event: fim\ndata: {}\n\n"));
    await enviarMensagem(deps(), "c1", "oi", { aoTexto: () => undefined, aoProposta: () => undefined }, fetchFn);
    expect((fetchFn.mock.calls[1][1] as { headers: Record<string, string> }).headers.Authorization).toBe("Bearer a1");
  });

  it("429 teto_ia e evento erro viram ErroApi", async () => {
    const cb = { aoTexto: () => undefined, aoProposta: () => undefined };
    await expect(enviarMensagem(deps(), "c1", "oi", cb, async () => sse('{"codigo":"teto_ia","mensagem":"limite"}', 429))).rejects.toMatchObject({ codigo: "teto_ia", status: 429 });
    await expect(enviarMensagem(deps(), "c1", "oi", cb, async () => sse('event: erro\ndata: {"codigo":"recusa","mensagem":"não"}\n\n'))).rejects.toBeInstanceOf(ErroApi);
    await expect(enviarMensagem(deps(), "c1", "oi", cb, async () => sse('event: texto\ndata: {"texto":"a"}\n\n'))).rejects.toMatchObject({ codigo: "interrompido" });
  });
});
