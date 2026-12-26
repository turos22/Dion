import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { abrirArmazemIdb, Fila } from "@dion/offline";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";

type Rota = (req: Request) => Response | Promise<Response>;

const PREFS = { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" };

function servidor(rotas: Record<string, Rota> = {}) {
  const chamadas: { metodo: string; caminho: string; corpo: string }[] = [];
  const fetchFn = vi.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? new Request(new URL(entrada, "http://teste"), init) : entrada;
    const chave = `${req.method} ${new URL(req.url).pathname.replace("/api/v1", "")}`;
    chamadas.push({ metodo: req.method, caminho: chave, corpo: req.method === "GET" ? "" : await req.clone().text() });
    if (rotas[chave]) return rotas[chave](req);
    if (chave.endsWith("/auth/renovar")) return resposta(200, { acesso: "a", renovacao: "r" });
    if (chave === "GET /eu") return resposta(200, { id: "u1", nome: "Arthur", email: "a@x.com", tem_senha: true, google_vinculado: true });
    if (chave === "GET /preferencias") return resposta(200, PREFS);
    if (chave === "PUT /preferencias") return resposta(200, PREFS);
    if (chave === "GET /categorias") return resposta(200, [{ id: "c1", nome: "Reunião" }]);
    if (chave === "GET /origens") return resposta(200, [{ id: "o1", nome: "E-mail" }]);
    if (chave === "GET /integracoes/google") return resposta(200, { configurada: true, conectada: false, revogada: false });
    if (chave === "POST /auth/sair") return resposta(204);
    return resposta(404, { codigo: "nao_encontrado", mensagem: "x" });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, chamadas };
}

beforeEach(() => {
  simularLargura(1200);
  delete document.documentElement.dataset.tema;
});
afterEach(() => vi.restoreAllMocks());

describe("Configuracoes", () => {
  it("TemaAplicado: escolher Escuro aplica data-tema e envia PUT com tema escuro", async () => {
    const { fetchFn, chamadas } = servidor();
    await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    fireEvent.click(await screen.findByRole("radio", { name: "Escuro" }));
    expect(document.documentElement.dataset.tema).toBe("escuro");
    await waitFor(() => {
      const put = chamadas.find((c) => c.caminho === "PUT /preferencias");
      expect(JSON.parse(put!.corpo).tema).toBe("escuro");
    });
  });

  it("SenhaCurta: nova senha com 9 caracteres dá erro no cliente, sem requisição", async () => {
    const { fetchFn, chamadas } = servidor();
    await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    fireEvent.change(await screen.findByLabelText("Senha atual"), { target: { value: "antiga-senha" } });
    fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: "123456789" } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar senha" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/10 caracteres/);
    expect(chamadas.some((c) => c.caminho === "POST /auth/senha/trocar")).toBe(false);
  });

  it("SairLimpa: após sair, cache vazio, sessão limpa e rota /entrar", async () => {
    const { fetchFn, chamadas } = servidor();
    const armazenamento = armazenamentoFalso("r0");
    const { router, deps } = await montar("/configuracoes", fetchFn, armazenamento);
    await deps.cache.gravar("hoje", { x: 1 });
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(chamadas.some((c) => c.caminho === "POST /auth/sair")).toBe(true);
    expect(await deps.cache.ler("hoje")).toBeNull();
    expect(await deps.cache.ler("preferencias")).toBeNull();
    expect(await armazenamento.lerRenovacao()).toBeNull();
    expect(deps.sessao.acesso()).toBeNull();
  });

  it("SairOffline: falha em /auth/sair não impede a limpeza local", async () => {
    const { fetchFn } = servidor({ "POST /auth/sair": () => { throw new TypeError("sem conexão"); } });
    const armazenamento = armazenamentoFalso("r0");
    const { router } = await montar("/configuracoes", fetchFn, armazenamento);
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(await armazenamento.lerRenovacao()).toBeNull();
  });

  it("SairComEnvioEmVoo: espera o esvaziar em andamento antes de limpar", async () => {
    const { fetchFn } = servidor();
    const banco = await abrirArmazemIdb(`teste-${crypto.randomUUID()}`);
    await new Fila(banco, async () => "ok", () => crypto.randomUUID()).adicionar("criar_tarefa", { nome: "x" });
    let liberar!: () => void;
    const enviar = vi.fn(() => new Promise<"ok">((r) => (liberar = () => r("ok"))));
    const { router, deps } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"), banco, enviar);
    await vi.waitFor(() => expect(enviar).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await new Promise((r) => setTimeout(r, 50));
    expect(router.state.location.pathname).toBe("/configuracoes");
    liberar();
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(await deps.fila.listar()).toEqual([]);
  });

  it("SairComFila: com itens pendentes pede confirmação e depois esvazia a fila", async () => {
    const { fetchFn } = servidor();
    const banco = await abrirArmazemIdb(`teste-${crypto.randomUUID()}`);
    const { router } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"), banco);
    const fila = new Fila(banco, async () => "ok", () => crypto.randomUUID());
    await fila.adicionar("criar_tarefa", { nome: "x" });
    await fila.adicionar("criar_tarefa", { nome: "y" });
    await waitFor(async () => expect((await fila.listar()).length).toBe(2));
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    expect(await screen.findByText(/2 itens ainda não enviados serão perdidos/)).toBeTruthy();
    expect(router.state.location.pathname).toBe("/configuracoes");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(await fila.listar()).toEqual([]);
  });

  it("FusoInvalida: salvar o fuso invalida hoje, mes, arvore e preferencias", async () => {
    const { fetchFn, chamadas } = servidor();
    const { deps } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    const espiao = vi.spyOn(deps.queryClient, "invalidateQueries");
    fireEvent.change(await screen.findByLabelText("Fuso horário"), { target: { value: "UTC" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar preferências" }));
    await waitFor(() => expect(chamadas.some((c) => c.caminho === "PUT /preferencias")).toBe(true));
    await waitFor(() => {
      const chaves = espiao.mock.calls.map((c) => (c[0] as { queryKey: string[] }).queryKey[0]);
      for (const k of ["hoje", "mes", "arvore", "preferencias"]) expect(chaves).toContain(k);
    });
  });

  it("TemaNoInicio: tema guardado no cache é aplicado ao iniciar", async () => {
    const { aplicarTemaDoCache } = await import("../tema/aplicar");
    const banco = await abrirArmazemIdb(`teste-${crypto.randomUUID()}`);
    const { Cache } = await import("@dion/offline");
    const cache = new Cache(banco);
    await cache.gravar("preferencias", { ...PREFS, tema: "escuro" });
    await aplicarTemaDoCache(cache);
    expect(document.documentElement.dataset.tema).toBe("escuro");
  });

  it("CategoriaExcluir: excluir pede confirmação e então chama DELETE", async () => {
    const { fetchFn, chamadas } = servidor({ "DELETE /categorias/c1": () => resposta(204) });
    await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir categoria Reunião" }));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(chamadas.some((c) => c.caminho === "DELETE /categorias/c1")).toBe(true));
  });

  it("SairPendura: /auth/sair sem resposta não trava; vai a /entrar com armazenamento limpo", async () => {
    const { fetchFn } = servidor({ "POST /auth/sair": () => new Promise<Response>(() => {}) });
    const armazenamento = armazenamentoFalso("r0");
    const { router } = await montar("/configuracoes", fetchFn, armazenamento);
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(await armazenamento.lerRenovacao()).toBeNull();
  });

  it("SairLeituraLenta: leitura que termina após o logout não regrava o cache", async () => {
    let liberar!: () => void;
    const porta = new Promise<void>((r) => (liberar = r));
    const { fetchFn } = servidor({
      "GET /eu": async () => {
        await porta;
        return resposta(200, { id: "u1", nome: "Arthur", email: "a@x.com", tem_senha: true, google_vinculado: true });
      },
    });
    const { router, deps } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    liberar();
    await new Promise((r) => setTimeout(r, 100));
    expect(await deps.cache.ler("eu")).toBeNull();
  });

  it("SairFalhaLimpeza: se apagar o cache falhar, avisa e encerra a sessão mesmo assim", async () => {
    const erroLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchFn } = servidor();
    const armazenamento = armazenamentoFalso("r0");
    const { router, deps } = await montar("/configuracoes", fetchFn, armazenamento);
    vi.spyOn(deps.cache, "limparTudo").mockRejectedValue(new Error("falha"));
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não foi possível apagar os dados locais deste aparelho/);
    expect(await armazenamento.lerRenovacao()).toBeNull();
    expect(erroLog).toHaveBeenCalled();
  });

  it("SairRestauraTema: volta data-tema para sistema e não volta à tela protegida", async () => {
    const { fetchFn } = servidor();
    const { router } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    fireEvent.click(await screen.findByRole("radio", { name: "Escuro" }));
    fireEvent.click(screen.getByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(document.documentElement.dataset.tema).toBe("sistema");
    await router.navigate("/configuracoes");
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
  });

  it("SairFalhaLenta: falha tardia ao apagar o cache ainda mostra o aviso em /entrar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { fetchFn } = servidor();
    const { router, deps } = await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
    vi.spyOn(deps.cache, "limparTudo").mockImplementation(() => new Promise((_, rej) => setTimeout(() => rej(new Error("falha")), 50)));
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Não foi possível apagar os dados locais deste aparelho/);
  });

  describe("Integrações", () => {
    const situacao = (s: Record<string, unknown>): Rota => () => resposta(200, { configurada: true, conectada: false, revogada: false, ...s });
    const secao = async () => within(await screen.findByRole("region", { name: "Integrações" }));

    it("NaoConfigurada: configurada=false mostra o aviso e nenhum botão", async () => {
      const { fetchFn } = servidor({ "GET /integracoes/google": situacao({ configurada: false }) });
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
      const s = await secao();
      expect(await s.findByText("Não configurada no servidor")).toBeTruthy();
      expect(s.queryByRole("button", { name: "Conectar Google Agenda" })).toBeNull();
    });

    it("Conectar: manda volta e abre a URL devolvida", async () => {
      const abrir = vi.fn();
      const { fetchFn, chamadas } = servidor({ "POST /integracoes/google/conectar": () => resposta(200, { url: "https://accounts.google.com/x" }) });
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"), undefined, undefined, { externo: { volta: "https://dion.exemplo/configuracoes", abrir } });
      fireEvent.click(await (await secao()).findByRole("button", { name: "Conectar Google Agenda" }));
      await waitFor(() => expect(abrir).toHaveBeenCalledWith("https://accounts.google.com/x"));
      const post = chamadas.find((c) => c.caminho === "POST /integracoes/google/conectar");
      expect(JSON.parse(post!.corpo)).toEqual({ volta: "https://dion.exemplo/configuracoes" });
    });

    it("ConectarNaoConfigurada: 503 integracao_nao_configurada mostra o aviso", async () => {
      const { fetchFn } = servidor({ "POST /integracoes/google/conectar": () => resposta(503, { codigo: "integracao_nao_configurada", mensagem: "x" }) });
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"), undefined, undefined, { externo: { volta: "v", abrir: vi.fn() } });
      const s = await secao();
      fireEvent.click(await s.findByRole("button", { name: "Conectar Google Agenda" }));
      expect(await s.findByText("Não configurada no servidor")).toBeTruthy();
    });

    it("Conectada: mostra o último envio e desconecta com confirmação", async () => {
      let conectada = true;
      const { fetchFn, chamadas } = servidor({
        "GET /integracoes/google": () => resposta(200, { configurada: true, conectada, revogada: false, ultimo_envio: conectada ? "2026-12-26T13:05:00Z" : null }),
        "DELETE /integracoes/google": () => { conectada = false; return resposta(204); },
      });
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
      const s = await secao();
      expect(await s.findByText("Conectado · último envio 26/12 10:05")).toBeTruthy();
      fireEvent.click(s.getByRole("button", { name: "Desconectar" }));
      expect(chamadas.some((c) => c.caminho === "DELETE /integracoes/google")).toBe(false);
      fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
      await waitFor(() => expect(chamadas.some((c) => c.caminho === "DELETE /integracoes/google")).toBe(true));
      expect(await s.findByRole("button", { name: "Conectar Google Agenda" })).toBeTruthy();
    });

    it("Revogada: pede para reconectar", async () => {
      const { fetchFn } = servidor({ "GET /integracoes/google": situacao({ revogada: true }) });
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
      const s = await secao();
      expect(await s.findByText("Acesso revogado — reconecte")).toBeTruthy();
      expect(s.getByRole("button", { name: "Conectar Google Agenda" })).toBeTruthy();
    });

    it.each([
      ["conectado", "status", "Google Agenda conectada."],
      ["negado", "status", "Conexão com o Google cancelada."],
      ["erro", "alert", "Não foi possível conectar. Tente de novo."],
    ])("Retorno ?google=%s mostra o aviso", async (valor, papel, texto) => {
      const { fetchFn } = servidor();
      await montar(`/configuracoes?google=${valor}`, fetchFn, armazenamentoFalso("r0"));
      const s = await secao();
      expect((await s.findByRole(papel)).textContent).toBe(texto);
    });

    it("Foco: ganhar foco re-consulta a situação", async () => {
      const { fetchFn, chamadas } = servidor();
      await montar("/configuracoes", fetchFn, armazenamentoFalso("r0"));
      await secao();
      const antes = chamadas.filter((c) => c.caminho === "GET /integracoes/google").length;
      window.dispatchEvent(new Event("focus"));
      await waitFor(() => expect(chamadas.filter((c) => c.caminho === "GET /integracoes/google").length).toBeGreaterThan(antes));
    });
  });
});
