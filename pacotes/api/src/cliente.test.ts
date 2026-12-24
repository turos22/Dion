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

  function montar(renovar: () => Response | Promise<Response>, aceitar = "Bearer novo") {
    const contagem = { renovar: 0, outras: 0 };
    const fetchFn = vi.fn(async (entrada: Request | string | URL, init?: RequestInit) => {
      const req = entrada instanceof Request ? entrada : new Request(entrada, init);
      const url = new URL(req.url).pathname;
      if (url === "/api/v1/auth/entrar") return sessaoJson("velho", "r1");
      if (url === "/api/v1/auth/renovar") {
        contagem.renovar++;
        return renovar();
      }
      contagem.outras++;
      return req.headers.get("authorization") === aceitar ? json({ ok: true }) : json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
    }) as unknown as typeof fetch;
    return { fetchFn, contagem };
  }

  for (const [nome, falha] of [
    ["5xx", () => json({ codigo: "x", mensagem: "x" }, 503)],
    ["429", () => json({ codigo: "x", mensagem: "x" }, 429)],
    ["erro de rede", () => Promise.reject(new TypeError("falhou"))],
  ] as const) {
    it(`RenovacaoIndisponivel (${nome}): mantém sessão e responde 503 sessao_indisponivel`, async () => {
      const { fetchFn, contagem } = montar(falha as () => Response);
      const arm = armazenamentoFalso();
      const sessao = new Sessao(arm, BASE, fetchFn);
      const aoExpirar = vi.fn();
      sessao.aoExpirar(aoExpirar);
      await sessao.entrar("a@b.c", "senha");
      const cliente = criarCliente(sessao, BASE, fetchFn);

      const rs = await Promise.all([cliente.GET("/eu"), cliente.GET("/setores")]);

      expect(rs.map((r) => r.response.status)).toEqual([503, 503]);
      expect((rs[0]!.error as { codigo: string }).codigo).toBe("sessao_indisponivel");
      expect(contagem.renovar).toBe(1);
      expect(aoExpirar).not.toHaveBeenCalled();
      expect(arm.limpar).not.toHaveBeenCalled();
      expect(await arm.lerRenovacao()).toBe("r1");
    });
  }

  it("ExpiracaoConcorrente: 3 GETs, renovação 401 -> 1 renovação, 1 aoExpirar, 1 limpar", async () => {
    const { fetchFn, contagem } = montar(async () => {
      await new Promise((r) => setTimeout(r, 10));
      return json({ codigo: "x", mensagem: "x" }, 401);
    });
    const arm = armazenamentoFalso();
    const sessao = new Sessao(arm, BASE, fetchFn);
    const aoExpirar = vi.fn();
    sessao.aoExpirar(aoExpirar);
    await sessao.entrar("a@b.c", "senha");
    const cliente = criarCliente(sessao, BASE, fetchFn);

    const rs = await Promise.all([cliente.GET("/eu"), cliente.GET("/setores"), cliente.GET("/categorias")]);

    expect(rs.map((r) => r.response.status)).toEqual([401, 401, 401]);
    expect(contagem.renovar).toBe(1);
    expect(aoExpirar).toHaveBeenCalledTimes(1);
    expect(arm.limpar).toHaveBeenCalledTimes(1);
  });

  it("TokenDefasado: 401 com token já trocado repete direto, sem nova renovação", async () => {
    const { fetchFn, contagem } = montar(() => sessaoJson("novo"));
    const sessao = new Sessao(armazenamentoFalso(), BASE, fetchFn);
    await sessao.entrar("a@b.c", "senha");
    const cliente = criarCliente(sessao, BASE, fetchFn);
    const original = fetchFn as unknown as ReturnType<typeof vi.fn>;
    const impl = original.getMockImplementation() as (e: Request | string | URL, i?: RequestInit) => Promise<Response>;
    let primeira = true;
    original.mockImplementation(async (e: Request | string | URL, i?: RequestInit) => {
      const req = e instanceof Request ? e : new Request(e, i);
      if (primeira && new URL(req.url).pathname === "/api/v1/eu") {
        primeira = false;
        await sessao.renovar();
        return json({ codigo: "nao_autenticado", mensagem: "x" }, 401);
      }
      return impl(e, i);
    });
    expect(sessao.acesso()).toBe("velho");

    const { response } = await cliente.GET("/eu");

    expect(response.status).toBe(200);
    expect(contagem.renovar).toBe(1);
  });

  it("OuvinteComDefeito: exceção de um ouvinte não impede os demais", async () => {
    const { fetchFn } = montar(() => json({ codigo: "x", mensagem: "x" }, 401));
    const sessao = new Sessao(armazenamentoFalso(), BASE, fetchFn);
    const segundo = vi.fn();
    sessao.aoExpirar(() => {
      throw new Error("boom");
    });
    sessao.aoExpirar(segundo);
    await sessao.entrar("a@b.c", "senha");

    expect(await sessao.renovar()).toBe("expirada");
    expect(segundo).toHaveBeenCalledTimes(1);
  });

  it("aoExpirar devolve função que cancela a inscrição", async () => {
    const sessao = new Sessao(armazenamentoFalso(null), "http://x/api/v1", vi.fn() as unknown as typeof fetch);
    const ouvinte = vi.fn();
    const cancelar = sessao.aoExpirar(ouvinte);
    cancelar();
    expect(await sessao.renovar()).toBe("expirada");
    expect(ouvinte).not.toHaveBeenCalled();
  });

  it("login durante renovação inicial sem token: token novo sobrevive e não expira", async () => {
    const a = armazenamentoFalso(null);
    let liberar!: () => void;
    const portao = new Promise<void>((r) => (liberar = r));
    a.lerRenovacao.mockImplementationOnce(async () => {
      await portao;
      return null;
    });
    const sessao = new Sessao(a, "http://x/api/v1", vi.fn(async () => sessaoJson("novo", "r-login")) as unknown as typeof fetch);
    const ouvinte = vi.fn();
    sessao.aoExpirar(ouvinte);
    const renovacao = sessao.renovar();
    await sessao.entrar("a@b.com", "s");
    liberar();
    expect(await renovacao).toBe("ok");
    expect(await a.lerRenovacao()).toBe("r-login");
    expect(sessao.acesso()).toBe("novo");
    expect(a.limpar).not.toHaveBeenCalled();
    expect(ouvinte).not.toHaveBeenCalled();
  });

  it("401 na renovação após login concorrente: token novo sobrevive", async () => {
    const a = armazenamentoFalso("r1");
    let responder!: (r: Response) => void;
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith("/auth/renovar") ? new Promise<Response>((r) => (responder = r)) : sessaoJson("novo", "r-login"),
    );
    const sessao = new Sessao(a, "http://x/api/v1", fetchFn as unknown as typeof fetch);
    const ouvinte = vi.fn();
    sessao.aoExpirar(ouvinte);
    const renovacao = sessao.renovar();
    await vi.waitFor(() => expect(responder).toBeTypeOf("function"));
    await sessao.entrar("a@b.com", "s");
    responder(json({ codigo: "nao_autenticado", mensagem: "x" }, 401));
    expect(await renovacao).toBe("ok");
    expect(await a.lerRenovacao()).toBe("r-login");
    expect(sessao.acesso()).toBe("novo");
    expect(a.limpar).not.toHaveBeenCalled();
    expect(ouvinte).not.toHaveBeenCalled();
  });
});
