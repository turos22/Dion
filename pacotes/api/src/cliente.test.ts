import { describe, expect, it, vi } from "vitest";
import { ErroApi, Sessao, criarCliente, exigir, type ArmazenamentoSessao } from "./index";

const BASE = "http://dion.test/api/v1";

function armazenamentoFalso(renovacao: string | null = "r1") {
  let atual = renovacao;
  const a = {
    lerRenovacao: vi.fn(async () => atual),
    gravarRenovacao: vi.fn(async (t: string) => {
      atual = t;
    }),
    limpar: vi.fn(async () => {
      atual = null;
    }),
  } satisfies ArmazenamentoSessao;
  return a;
}

const json = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

const sessaoJson = (acesso: string, renovacao = "r2") =>
  json({ acesso, renovacao, acesso_expira: "2026-12-24T12:00:00Z" });

describe("sessão e cliente", () => {
  it("RenovacaoUnica: três 401 simultâneos geram uma só renovação e todos são repetidos", async () => {
    const chamadas: Array<{ url: string; auth: string | null }> = [];
    const fetchFn = vi.fn(async (entrada: Request | string | URL, init?: RequestInit) => {
      const req = entrada instanceof Request ? entrada : new Request(entrada, init);
      const url = new URL(req.url).pathname;
      chamadas.push({ url, auth: req.headers.get("authorization") });
      if (url === "/api/v1/auth/entrar") return sessaoJson("velho", "r1");
      if (url === "/api/v1/auth/renovar") {
        await new Promise((r) => setTimeout(r, 10));
        return sessaoJson("novo");
      }
      return req.headers.get("authorization") === "Bearer novo" ? json({ ok: true }) : json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
    }) as unknown as typeof fetch;

    const sessao = new Sessao(armazenamentoFalso(), BASE, fetchFn);
    await sessao.entrar("a@b.c", "senha");
    const cliente = criarCliente(sessao, BASE, fetchFn);

    const rs = await Promise.all([cliente.GET("/eu"), cliente.GET("/setores"), cliente.GET("/categorias")]);

    expect(rs.map((r) => r.response.status)).toEqual([200, 200, 200]);
    expect(chamadas.filter((c) => c.url === "/api/v1/auth/renovar")).toHaveLength(1);
    const repetidas = chamadas.filter((c) => c.url !== "/api/v1/auth/entrar" && c.url !== "/api/v1/auth/renovar" && c.auth === "Bearer novo");
    expect(repetidas).toHaveLength(3);
  });

  it("RenovacaoFalhaExpira: renovação 401 limpa a sessão, avisa uma vez e não insiste", async () => {
    let renovacoes = 0;
    const fetchFn = vi.fn(async (entrada: Request | string | URL, init?: RequestInit) => {
      const req = entrada instanceof Request ? entrada : new Request(entrada, init);
      const url = new URL(req.url).pathname;
      if (url === "/api/v1/auth/entrar") return sessaoJson("velho", "r1");
      if (url === "/api/v1/auth/renovar") {
        renovacoes++;
        return json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
      }
      return json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
    }) as unknown as typeof fetch;

    const arm = armazenamentoFalso();
    const sessao = new Sessao(arm, BASE, fetchFn);
    const aoExpirar = vi.fn();
    sessao.aoExpirar(aoExpirar);
    await sessao.entrar("a@b.c", "senha");
    const cliente = criarCliente(sessao, BASE, fetchFn);

    const { response } = await cliente.GET("/eu");

    expect(response.status).toBe(401);
    expect(renovacoes).toBe(1);
    expect(aoExpirar).toHaveBeenCalledTimes(1);
    expect(arm.limpar).toHaveBeenCalledTimes(1);
    expect(sessao.acesso()).toBeNull();
  });

  it("EntrarGuardaRenovacao: grava só a renovação; acesso fica em memória", async () => {
    const fetchFn = vi.fn(async () => sessaoJson("acesso-secreto", "renovacao-1")) as unknown as typeof fetch;
    const arm = armazenamentoFalso(null);
    const sessao = new Sessao(arm, BASE, fetchFn);

    await sessao.entrar("a@b.c", "senha");

    expect(sessao.acesso()).toBe("acesso-secreto");
    expect(arm.gravarRenovacao).toHaveBeenCalledWith("renovacao-1");
    expect(JSON.stringify(arm.gravarRenovacao.mock.calls)).not.toContain("acesso-secreto");
  });

  it("repete requisição com corpo (POST) após renovar", async () => {
    const corpos: string[] = [];
    const fetchFn = vi.fn(async (entrada: Request | string | URL, init?: RequestInit) => {
      const req = entrada instanceof Request ? entrada : new Request(entrada, init);
      const url = new URL(req.url).pathname;
      if (url === "/api/v1/auth/entrar") return sessaoJson("velho", "r1");
      if (url === "/api/v1/auth/renovar") return sessaoJson("novo");
      corpos.push(await req.text());
      return req.headers.get("authorization") === "Bearer novo" ? json({ ok: true }) : json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
    }) as unknown as typeof fetch;

    const sessao = new Sessao(armazenamentoFalso(), BASE, fetchFn);
    await sessao.entrar("a@b.c", "senha");
    const cliente = criarCliente(sessao, BASE, fetchFn);

    const { response } = await cliente.POST("/setores", { body: { nome: "Casa" } as never });

    expect(response.status).toBe(200);
    expect(corpos).toEqual(['{"nome":"Casa"}', '{"nome":"Casa"}']);
  });

  it("ErroApiTipado: exigir lança ErroApi com status, código e detalhes", async () => {
    const fetchFn = vi.fn(async () =>
      json({ codigo: "conflito_periodo", mensagem: "conflito", detalhes: { afetadas: [{ id: 1 }] } }, 409),
    ) as unknown as typeof fetch;
    const sessao = new Sessao(armazenamentoFalso(), BASE, fetchFn);
    const cliente = criarCliente(sessao, BASE, fetchFn);

    const r = await cliente.GET("/eu");
    let erro: unknown;
    try {
      exigir(r as never);
    } catch (e) {
      erro = e;
    }

    expect(erro).toBeInstanceOf(ErroApi);
    const e = erro as ErroApi;
    expect(e.status).toBe(409);
    expect(e.codigo).toBe("conflito_periodo");
    expect(e.detalhes).toEqual({ afetadas: [{ id: 1 }] });
  });
});
