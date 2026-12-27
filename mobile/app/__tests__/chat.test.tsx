import { act, cleanup, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { ExpoSpeechRecognitionModule } from "expo-speech-recognition";
const voz = require("expo-speech-recognition") as { __emitir: (n: string, e?: unknown) => void; __permitir: (v: boolean) => void };
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";
import { json, semRede, servidor as servidorBase, type Chamada } from "../../testes/tarefas";

const sse = (corpo: string) => Promise.resolve(new Response(corpo, { status: 200, headers: { "content-type": "text/event-stream" } }));

const PROPOSTA = { id: "p1", conversa_id: "c1", nome: "Comprar pão", area_id: "s1", area_nome: "Casa", data: "2026-12-30", hora: "08:30", estado: "pendente", tarefa_id: null };

function servidor(extras: Record<string, (c: Chamada) => Promise<Response>> = {}) {
  return servidorBase({
    "GET /ia": () => json(200, { disponivel: true }),
    "GET /chat/conversas": () => json(200, []),
    "POST /chat/conversas": () => json(201, { id: "c1", titulo: "", criada_em: "2026-12-27T00:00:00Z", alterada_em: "2026-12-27T00:00:00Z" }),
    "GET /chat/conversas/c1": () => json(200, { conversa: { id: "c1", titulo: "", criada_em: "x", alterada_em: "x" }, mensagens: [], propostas: [] }),
    "POST /chat/conversas/c1/mensagens": () =>
      sse(`event: texto\ndata: {"texto":"Vou "}\n\nevent: texto\ndata: {"texto":"propor."}\n\nevent: proposta\ndata: ${JSON.stringify(PROPOSTA)}\n\nevent: fim\ndata: {}\n\n`),
    ...extras,
  });
}

async function abrir() {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  return renderRouter({ ...rotas(), "(abas)/chat": require("../(abas)/chat") }, { initialUrl: "/chat" });
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe("Aba Chat", () => {
  it("envia, mostra o texto transmitido e o cartão; Criar confirma a proposta", async () => {
    const chamadas = servidor({ "POST /chat/propostas/p1/confirmar": () => json(200, { ...PROPOSTA, estado: "criada", tarefa_id: "t9" }) });
    await abrir();
    await fireEvent.changeText(await screen.findByLabelText("Mensagem"), "lembre do pão");
    await fireEvent.press(screen.getByLabelText("Enviar"));
    expect(await screen.findByText("Vou propor.")).toBeTruthy();
    expect(screen.getByText("lembre do pão")).toBeTruthy();
    expect(screen.getByText("Comprar pão")).toBeTruthy();
    expect(screen.getByText("Casa · 30/12/2026 às 08:30")).toBeTruthy();
    const envio = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/chat/conversas/c1/mensagens"));
    expect(envio).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Criar Comprar pão"));
    await waitFor(() => expect(chamadas.map((c) => c.metodo + " " + c.url.replace(/^.*api.v1/, "")).join("\n")).toContain("confirmar"));
    expect(await screen.findByText("Criada")).toBeTruthy();
    expect(chamadas.some((c) => c.url.endsWith("/chat/propostas/p1/confirmar"))).toBe(true);
  });

  it("conversa nova mostra saudação e cartões; tocar um cartão envia o texto", async () => {
    const chamadas = servidor();
    await abrir();
    expect(await screen.findByText("Como posso ajudar hoje?")).toBeTruthy();
    for (const s of ["O que tenho para hoje?", "Resumo da minha semana", "Criar uma tarefa", "O que concluí este mês?"]) {
      expect(screen.getByRole("button", { name: s })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole("button", { name: "O que tenho para hoje?" }));
    expect(await screen.findByText("Vou propor.")).toBeTruthy();
    expect(screen.getByText("O que tenho para hoje?")).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/chat/conversas/c1/mensagens"))).toBe(true);
    expect(screen.queryByText("Como posso ajudar hoje?")).toBeNull();
  });

  it("Criar uma tarefa preenche o campo sem enviar", async () => {
    const chamadas = servidor();
    await abrir();
    await fireEvent.press(await screen.findByRole("button", { name: "Criar uma tarefa" }));
    expect(screen.getByLabelText("Mensagem").props.value).toBe("Criar tarefa: ");
    expect(chamadas.some((c) => c.url.endsWith("/mensagens"))).toBe(false);
  });

  it("enviar fica desabilitado sem texto", async () => {
    servidor();
    await abrir();
    const enviar = await screen.findByLabelText("Enviar");
    expect(enviar.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(screen.getByLabelText("Mensagem"), "   ");
    expect(screen.getByLabelText("Enviar").props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    await fireEvent.changeText(screen.getByLabelText("Mensagem"), "oi");
    expect(screen.getByLabelText("Enviar").props.accessibilityState).toEqual(expect.objectContaining({ disabled: false }));
  });

  it("mostra os três pontinhos enquanto a resposta não começa e o ícone do Dion na resposta", async () => {
    let liberar: (r: Response) => void = () => undefined;
    servidor({ "POST /chat/conversas/c1/mensagens": () => new Promise<Response>((r) => (liberar = r)) });
    await abrir();
    await fireEvent.changeText(await screen.findByLabelText("Mensagem"), "oi");
    await fireEvent.press(screen.getByLabelText("Enviar"));
    expect(await screen.findByTestId("digitando")).toBeTruthy();
    expect(screen.getByLabelText("Respondendo")).toBeTruthy();
    liberar(new Response(`event: texto\ndata: {"texto":"Olá"}\n\nevent: fim\ndata: {}\n\n`, { status: 200, headers: { "content-type": "text/event-stream" } }));
    expect(await screen.findByText("Olá")).toBeTruthy();
    expect(screen.queryByTestId("digitando")).toBeNull();
    expect(screen.getAllByTestId("avatar-dion").length).toBe(1);
  });

  it("ditado em pt-BR preenche o campo com os resultados parciais e para ao tocar de novo", async () => {
    servidor();
    await abrir();
    await fireEvent.changeText(await screen.findByLabelText("Mensagem"), "Oi");
    await fireEvent.press(screen.getByLabelText("Ditar"));
    await waitFor(() => expect(ExpoSpeechRecognitionModule.start).toHaveBeenCalledWith(expect.objectContaining({ lang: "pt-BR", interimResults: true })));
    expect(await screen.findByLabelText("Parar ditado")).toBeTruthy();
    await act(() => voz.__emitir("result", { isFinal: false, results: [{ transcript: "lembre", confidence: 0, segments: [] }] }));
    expect(screen.getByLabelText("Mensagem").props.value).toBe("Oi lembre");
    await act(() => voz.__emitir("result", { isFinal: true, results: [{ transcript: "lembre do pão", confidence: 0.9, segments: [] }] }));
    expect(screen.getByLabelText("Mensagem").props.value).toBe("Oi lembre do pão");
    await fireEvent.press(screen.getByLabelText("Parar ditado"));
    expect(ExpoSpeechRecognitionModule.stop).toHaveBeenCalled();
    expect(await screen.findByLabelText("Ditar")).toBeTruthy();
  });

  it("permissão de microfone negada mostra um aviso e não escuta", async () => {
    servidor();
    voz.__permitir(false);
    await abrir();
    await fireEvent.press(await screen.findByLabelText("Ditar"));
    expect(await screen.findByText("Permita o microfone para ditar.")).toBeTruthy();
    expect(ExpoSpeechRecognitionModule.start).not.toHaveBeenCalled();
  });

  it("teto atingido mostra o aviso e descarta a resposta parcial", async () => {
    servidor({ "POST /chat/conversas/c1/mensagens": () => json(429, { codigo: "teto_ia", mensagem: "limite" }) });
    await abrir();
    await fireEvent.changeText(await screen.findByLabelText("Mensagem"), "oi");
    await fireEvent.press(screen.getByLabelText("Enviar"));
    expect(await screen.findByText("Limite mensal da IA atingido.")).toBeTruthy();
    expect(screen.queryByLabelText("Respondendo")).toBeNull();
  });

  it("abre a conversa mais recente com as mensagens guardadas", async () => {
    servidor({
      "GET /chat/conversas": () => json(200, [{ id: "c1", titulo: "Planejar", criada_em: "x", alterada_em: "x" }]),
      "GET /chat/conversas/c1": () =>
        json(200, { conversa: { id: "c1", titulo: "Planejar", criada_em: "x", alterada_em: "x" }, mensagens: [{ id: 1, papel: "user", texto: "Oi" }, { id: 2, papel: "assistant", texto: "Olá!" }], propostas: [] }),
    });
    await abrir();
    expect(await screen.findByText("Olá!")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Menu do Chat"));
    expect(await screen.findByText("Nova conversa")).toBeTruthy();
    expect(screen.getByText("Planejar")).toBeTruthy();
    await fireEvent.press(screen.getByText("Nova conversa"));
    await waitFor(() => expect(screen.queryByText("Olá!")).toBeNull());
  });

  it("sem IA no servidor avisa e esconde o campo", async () => {
    servidor({ "GET /ia": () => json(200, { disponivel: false }) });
    await abrir();
    expect(await screen.findByText("O Chat precisa da IA configurada no servidor.")).toBeTruthy();
    expect(screen.queryByLabelText("Mensagem")).toBeNull();
  });

  it("offline mostra Precisa de internet", async () => {
    servidor();
    semRede();
    await abrir();
    expect(await screen.findByText("Precisa de internet.")).toBeTruthy();
  });
});
