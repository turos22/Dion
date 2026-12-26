import { act, cleanup, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Cache, Fila } from "@dion/offline";
import { Alert } from "react-native";
import { Sessao } from "@dion/api";
import * as config from "../../src/config";
import { armazemPadrao, gravarUrlServidor, lerUrlServidor } from "../../src/config";
import { ESCURO, CLARO, aplicarTema } from "../../src/tema";
import { cancelarNotificacoesDoDion } from "../../src/notificacoes/agendar";
import { rotas } from "../../testes/rotas";
import { definirPermissao } from "../../src/notificacoes/permissao";

jest.mock("../../src/notificacoes/agendar", () => ({
  ...jest.requireActual("../../src/notificacoes/agendar"),
  cancelarNotificacoesDoDion: jest.fn(async () => undefined),
}));

const json = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

let prefs = { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "07:00", tema: "sistema" };

function servidor(extra: Record<string, (corpo: unknown) => Promise<Response>> = {}) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  globalThis.fetch = jest.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? null : entrada;
    const url = req ? req.url : (entrada as string);
    const metodo = (req ? req.method : init?.method ?? "GET").toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    const texto = req ? await req.clone().text() : (init?.body as string | undefined);
    const corpo = texto ? JSON.parse(texto) : null;
    chamadas.push({ metodo, caminho, corpo });
    const e = extra[`${metodo} ${caminho}`];
    if (e) return e(corpo);
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/eu") return json(200, { id: "u1", nome: "Arthur", email: "a@b.com", tem_senha: true, google_vinculado: false });
    if (metodo === "GET" && caminho === "/preferencias") return json(200, prefs);
    if (metodo === "PUT" && caminho === "/preferencias") return json(200, (prefs = corpo as typeof prefs));
    if (caminho === "/auth/sair") return json(204, null);
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
  return chamadas;
}

async function montar(url = "/configuracoes", espera: "principal" | "preferencias" | "servidor" | "senha" = "principal") {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  const todas = {
    ...rotas(),
    "(abas)/configuracoes": require("../(abas)/configuracoes"),
    "configuracoes/senha": require("../configuracoes/senha"),
    "configuracoes/preferencias": require("../configuracoes/preferencias"),
    "configuracoes/servidor": require("../configuracoes/servidor"),
  };
  const r = await renderRouter(todas, { initialUrl: url });
  if (espera === "principal") await screen.findByText("Arthur");
  if (espera === "preferencias") await screen.findByDisplayValue("America/Sao_Paulo");
  return r;
}

beforeEach(() => {
  prefs = { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "07:00", tema: "sistema" };
  aplicarTema("sistema");
});
afterEach(async () => {
  await cleanup();
  definirPermissao("desconhecida");
  jest.restoreAllMocks();
});

describe("Configuracoes", () => {
  it("avisa quando a permissão de notificação foi negada", async () => {
    servidor();
    definirPermissao("negada");
    await montar("/configuracoes/preferencias", "preferencias");
    expect(screen.getByText("Notificações desativadas no Android")).toBeTruthy();
  });

  it("agenda os 7 resumos a partir do cache ao abrir com o resumo ativo", async () => {
    prefs = { ...prefs, resumo_ativo: true };
    servidor();
    const agendar = jest.spyOn(require("expo-notifications"), "scheduleNotificationAsync");
    await montar();
    await waitFor(() => expect(agendar).toHaveBeenCalledTimes(7));
  });

  it("não mostra o aviso com a permissão concedida", async () => {
    servidor();
    await montar("/configuracoes/preferencias", "preferencias");
    expect(screen.queryByText("Notificações desativadas no Android")).toBeNull();
  });

  it("principal: mostra perfil, os 3 itens e Sair em #DC2626", async () => {
    servidor();
    await montar();
    expect(screen.getByText("a@b.com")).toBeTruthy();
    expect(screen.getByText("Trocar senha")).toBeTruthy();
    expect(screen.getByText("Preferências")).toBeTruthy();
    expect(screen.getByText("Servidor")).toBeTruthy();
    expect(screen.getByText("Integrações")).toBeTruthy();
    expect(screen.getByText("Sair")).toHaveStyle({ color: "#DC2626" });
  });

  it("principal: tocar em Preferências, Servidor e Trocar senha navega", async () => {
    servidor();
    await montar();
    await fireEvent.press(screen.getByText("Preferências"));
    await waitFor(() => expect(screen).toHavePathname("/configuracoes/preferencias"));
    expect(await screen.findByDisplayValue("America/Sao_Paulo")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen).toHavePathname("/configuracoes"));
    await fireEvent.press(screen.getByText("Servidor"));
    await waitFor(() => expect(screen).toHavePathname("/configuracoes/servidor"));
    expect(screen.getByDisplayValue("https://dion.exemplo.com")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Voltar" }));
    await fireEvent.press(await screen.findByText("Trocar senha"));
    await waitFor(() => expect(screen).toHavePathname("/configuracoes/senha"));
  });

  it("TemaAplicado: escolher Escuro aplica os tokens escuros e salva", async () => {
    const chamadas = servidor();
    await montar("/configuracoes/preferencias", "preferencias");
    const tela = await screen.findByTestId("tela-preferencias");
    expect(tela).toHaveStyle({ backgroundColor: CLARO.fundo2 });
    await fireEvent.press(await screen.findByRole("radio", { name: "Escuro" }));
    await waitFor(() => expect(screen.getByTestId("tela-preferencias")).toHaveStyle({ backgroundColor: ESCURO.fundo2 }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PUT" && (c.corpo as { tema: string }).tema === "escuro")).toBe(true));
  });

  it("trocar senha exige ao menos 10 caracteres", async () => {
    const chamadas = servidor({ "POST /auth/senha/trocar": () => json(204, null) });
    await montar("/configuracoes/senha", "senha");
    await fireEvent.changeText(await screen.findByLabelText("Senha atual"), "antiga123456");
    await fireEvent.changeText(screen.getByLabelText("Nova senha"), "curta");
    await fireEvent.press(screen.getByRole("button", { name: "Trocar senha" }));
    expect(await screen.findByText("A nova senha deve ter ao menos 10 caracteres.")).toBeTruthy();
    expect(chamadas.some((c) => c.caminho === "/auth/senha/trocar")).toBe(false);
    await fireEvent.changeText(screen.getByLabelText("Nova senha"), "nova-senha-longa");
    await fireEvent.press(screen.getByRole("button", { name: "Trocar senha" }));
    expect(await screen.findByText("Senha trocada. As outras sessões foram encerradas.")).toBeTruthy();
  });

  it("salvar o fuso grava as preferências", async () => {
    const chamadas = servidor();
    await montar("/configuracoes/preferencias", "preferencias");
    await fireEvent.changeText(await screen.findByDisplayValue("America/Sao_Paulo"), "Europe/Lisbon");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar preferências" }));
    expect(await screen.findByText("Preferências salvas.")).toBeTruthy();
    expect(chamadas.find((c) => c.metodo === "PUT")?.corpo).toMatchObject({ fuso: "Europe/Lisbon" });
  });

  it("SairComPendentes: espera o envio em curso até 5 s, limpa cache e fila, chama /auth/sair e cancela notificações", async () => {
    const chamadas = servidor({ "POST /tarefas": () => new Promise(() => undefined) });
    const armazem = await armazemPadrao();
    const cache = new Cache(armazem);
    await cache.gravar("hoje", { x: 1 });
    await new Fila(armazem, async () => "repetir", () => "k1").adicionar("criar_tarefa", { nome: "pendente" });
    await montar();
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/tarefas")).toBe(true));
    await fireEvent.press(await screen.findByRole("button", { name: "Sair" }));
    expect(await screen.findByText("1 item ainda não enviado será perdido. Sair mesmo assim?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar" }));
    // renderRouter liga timers falsos: o limite de 5 s corre só quando avançamos.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(4000);
    });
    expect(screen).toHavePathname("/configuracoes");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1500);
    });
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
    expect(await SecureStore.getItemAsync("dion.renovacao")).toBeNull();
    await waitFor(async () => expect(await new Fila(armazem, async () => "ok", () => "k").listar()).toEqual([]));
    expect(await cache.ler("hoje")).toBeFalsy();
    expect(cancelarNotificacoesDoDion).toHaveBeenCalled();
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.caminho === "/auth/sair")).toBe(true));
  });

  it("replanejamento em voo durante o logout termina antes do cancelamento (nada agendado depois)", async () => {
    prefs = { ...prefs, resumo_ativo: true };
    servidor();
    const eventos: string[] = [];
    let liberar!: () => void;
    const porta = new Promise<void>((r) => (liberar = r));
    jest.spyOn(require("expo-notifications"), "scheduleNotificationAsync").mockImplementation(async () => {
      eventos.push("agendando");
      await porta;
      eventos.push("agendado");
      return "id";
    });
    (cancelarNotificacoesDoDion as jest.Mock).mockImplementation(async () => {
      eventos.push("cancelado");
    });
    await montar();
    await waitFor(() => expect(eventos).toContain("agendando"));
    await fireEvent.press(await screen.findByRole("button", { name: "Sair" }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(1000);
    });
    expect(eventos).not.toContain("cancelado");
    liberar();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(100);
    });
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
    expect(eventos.indexOf("cancelado")).toBeGreaterThan(eventos.lastIndexOf("agendado"));
  });

  it("sessão expirada cancela as notificações do Dion e volta para entrar", async () => {
    servidor();
    const ouvintes: Array<() => void> = [];
    jest.spyOn(Sessao.prototype, "aoExpirar").mockImplementation((fn) => {
      ouvintes.push(fn);
      return () => undefined;
    });
    await montar();
    (cancelarNotificacoesDoDion as jest.Mock).mockClear();
    await act(async () => {
      ouvintes.forEach((fn) => fn());
    });
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
    expect(cancelarNotificacoesDoDion).toHaveBeenCalled();
  });

  it("falha ao gravar a nova URL: avisa, desloga e libera o botão", async () => {
    servidor();
    const alerta = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    await montar("/configuracoes/servidor", "servidor");
    jest.spyOn(config, "gravarUrlServidor").mockRejectedValue(new Error("disco cheio"));
    await fireEvent.changeText(screen.getByDisplayValue("https://dion.exemplo.com"), "https://outro.exemplo.com");
    await fireEvent.press(screen.getByRole("button", { name: "Trocar servidor" }));
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
    expect(alerta).toHaveBeenCalledWith("Não foi possível trocar o servidor.", "disco cheio");
    expect(await lerUrlServidor()).toBe("https://dion.exemplo.com");
  });

  it("trocar a URL do servidor desloga e grava a nova URL", async () => {
    const chamadas = servidor();
    await montar("/configuracoes/servidor", "servidor");
    await fireEvent.changeText(await screen.findByDisplayValue("https://dion.exemplo.com"), "https://outro.exemplo.com");
    await fireEvent.press(screen.getByRole("button", { name: "Trocar servidor" }));
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
    expect(await lerUrlServidor()).toBe("https://outro.exemplo.com");
    expect(await SecureStore.getItemAsync("dion.renovacao")).toBeNull();
    expect(cancelarNotificacoesDoDion).toHaveBeenCalled();
    await waitFor(() => expect(chamadas.some((c) => c.caminho === "/auth/sair")).toBe(true));
  });
});
