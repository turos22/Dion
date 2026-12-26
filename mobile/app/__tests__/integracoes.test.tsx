import { cleanup, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";
import { json } from "../../testes/tarefas";

jest.mock("expo-web-browser", () => ({ openAuthSessionAsync: jest.fn() }));
const abrirSessao = WebBrowser.openAuthSessionAsync as jest.Mock;

type Rota = (corpo: unknown) => Promise<Response>;

function servidor(extra: Record<string, Rota> = {}) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  globalThis.fetch = jest.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? null : entrada;
    const url = req ? req.url : (entrada as string);
    const metodo = (req ? req.method : init?.method ?? "GET").toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    const texto = req && metodo !== "GET" ? await req.clone().text() : "";
    const corpo = texto ? JSON.parse(texto) : null;
    chamadas.push({ metodo, caminho, corpo });
    const e = extra[`${metodo} ${caminho}`];
    if (e) return e(corpo);
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (caminho === "/integracoes/google") return json(200, { configurada: true, conectada: false, revogada: false });
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
  return chamadas;
}

const situacao = (s: Record<string, unknown>): Rota => () => json(200, { configurada: true, conectada: false, revogada: false, ...s });
const consultas = (cs: { metodo: string; caminho: string }[]) => cs.filter((c) => c.metodo === "GET" && c.caminho === "/integracoes/google").length;

async function montar() {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  await renderRouter({ ...rotas(), "configuracoes/integracoes": require("../configuracoes/integracoes") }, { initialUrl: "/configuracoes/integracoes" });
  await screen.findByTestId("tela-integracoes");
}

afterEach(async () => {
  await cleanup();
  abrirSessao.mockReset();
  jest.restoreAllMocks();
});

describe("Volta do OAuth por deep link", () => {
  it("DeepLinkErro: dion://integracoes?google=erro cai na tela de integrações com a mensagem", async () => {
    const chamadas = servidor();
    await gravarUrlServidor("https://dion.exemplo.com");
    await SecureStore.setItemAsync("dion.renovacao", "r0");
    await renderRouter(
      { ...rotas(), integracoes: require("../integracoes"), "configuracoes/integracoes": require("../configuracoes/integracoes") },
      { initialUrl: "/integracoes?google=erro" },
    );
    await screen.findByTestId("tela-integracoes");
    expect(await screen.findByText("Não foi possível conectar. Tente de novo.")).toBeTruthy();
    expect(screen).toHavePathname("/configuracoes/integracoes");
    await waitFor(() => expect(consultas(chamadas)).toBeGreaterThanOrEqual(1));
  });

  it("DeepLinkConectado: a tela aberta com ?google=conectado mostra o sucesso e consulta a situação", async () => {
    const chamadas = servidor();
    await gravarUrlServidor("https://dion.exemplo.com");
    await SecureStore.setItemAsync("dion.renovacao", "r0");
    await renderRouter({ ...rotas(), "configuracoes/integracoes": require("../configuracoes/integracoes") }, { initialUrl: "/configuracoes/integracoes?google=conectado" });
    expect(await screen.findByText("Google Agenda conectada.")).toBeTruthy();
    await waitFor(() => expect(consultas(chamadas)).toBeGreaterThanOrEqual(1));
  });
});

describe("Integrações", () => {
  it("NaoConfigurada: configurada=false mostra o aviso e nenhum botão", async () => {
    servidor({ "GET /integracoes/google": situacao({ configurada: false }) });
    await montar();
    expect(await screen.findByText("Não configurada no servidor")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar Google Agenda" })).toBeNull();
  });

  it("Conectar: abre a sessão com dion://integracoes e re-consulta ao voltar", async () => {
    abrirSessao.mockResolvedValue({ type: "success", url: "dion://integracoes?google=conectado" });
    const chamadas = servidor({ "POST /integracoes/google/conectar": () => json(200, { url: "https://accounts.google.com/x" }) });
    await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Conectar Google Agenda" }));
    await waitFor(() => expect(abrirSessao).toHaveBeenCalledWith("https://accounts.google.com/x", "dion://integracoes"));
    expect(chamadas.find((c) => c.caminho === "/integracoes/google/conectar")!.corpo).toEqual({ volta: "dion://integracoes" });
    expect(await screen.findByText("Google Agenda conectada.")).toBeTruthy();
    await waitFor(() => expect(consultas(chamadas)).toBeGreaterThanOrEqual(1));
  });

  it.each([
    ["negado", "Conexão com o Google cancelada."],
    ["erro", "Não foi possível conectar. Tente de novo."],
  ])("Retorno ?google=%s mostra o aviso", async (valor, texto) => {
    abrirSessao.mockResolvedValue({ type: "success", url: `dion://integracoes?google=${valor}` });
    servidor({ "POST /integracoes/google/conectar": () => json(200, { url: "https://accounts.google.com/x" }) });
    await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Conectar Google Agenda" }));
    expect(await screen.findByText(texto)).toBeTruthy();
  });

  it("ConectarNaoConfigurada: 503 integracao_nao_configurada mostra o aviso", async () => {
    servidor({ "POST /integracoes/google/conectar": () => json(503, { codigo: "integracao_nao_configurada", mensagem: "x" }) });
    await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Conectar Google Agenda" }));
    expect(await screen.findByText("Não configurada no servidor")).toBeTruthy();
    expect(abrirSessao).not.toHaveBeenCalled();
  });

  it("Conectada: mostra o último envio e desconecta com confirmação", async () => {
    let conectada = true;
    const chamadas = servidor({
      "GET /integracoes/google": () => json(200, { configurada: true, conectada, revogada: false, ultimo_envio: conectada ? "2026-12-26T13:05:00Z" : null }),
      "DELETE /integracoes/google": () => { conectada = false; return json(204); },
    });
    await montar();
    expect(await screen.findByText("Conectado · último envio 26/12 10:05")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Desconectar" }));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(true));
    expect(await screen.findByRole("button", { name: "Conectar Google Agenda" })).toBeTruthy();
  });

  it("Revogada: pede para reconectar", async () => {
    servidor({ "GET /integracoes/google": situacao({ revogada: true }) });
    await montar();
    expect(await screen.findByText("Acesso revogado — reconecte")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar Google Agenda" })).toBeTruthy();
  });
});
