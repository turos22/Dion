import { cleanup, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";
import { json } from "../../testes/tarefas";

function servidor() {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  let lista = [{ id: "k1", nome: "James", criado_em: "2026-12-27T13:00:00Z", ultimo_uso_em: null }];
  globalThis.fetch = jest.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? null : entrada;
    const url = req ? req.url : (entrada as string);
    const metodo = (req ? req.method : init?.method ?? "GET").toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    const texto = req && metodo !== "GET" ? await req.clone().text() : "";
    const corpo = texto ? JSON.parse(texto) : null;
    chamadas.push({ metodo, caminho, corpo });
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (metodo === "GET" && caminho === "/tokens") return json(200, lista);
    if (metodo === "POST" && caminho === "/tokens") {
      const token = { id: "k2", nome: (corpo as { nome: string }).nome, criado_em: "2026-12-27T14:00:00Z", ultimo_uso_em: null };
      lista = [token, ...lista];
      return json(201, { token, segredo: "dion_pat_SEGREDO" });
    }
    if (metodo === "DELETE" && caminho === "/tokens/k1") {
      lista = lista.filter((k) => k.id !== "k1");
      return json(204, null);
    }
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
  return chamadas;
}

async function montar() {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  await renderRouter({ ...rotas(), "configuracoes/tokens": require("../configuracoes/tokens") }, { initialUrl: "/configuracoes/tokens" });
  await screen.findByTestId("tela-tokens");
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe("Tokens de acesso", () => {
  it("ListaENovo: lista com criado e último uso; novo token aparece uma vez com o aviso", async () => {
    const chamadas = servidor();
    await montar();
    expect(await screen.findByText("James")).toBeTruthy();
    expect(screen.getByText("Criado 27/12/2026 10:00")).toBeTruthy();
    expect(screen.getByText("Nunca usado")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Novo token" }));
    await fireEvent.changeText(screen.getByLabelText("Nome do token"), "Claude Desktop");
    await fireEvent.press(screen.getByRole("button", { name: "Criar token" }));
    expect(await screen.findByText("Guarde agora, não será mostrado de novo.")).toBeTruthy();
    expect(screen.getByTestId("token-novo").props.value).toBe("dion_pat_SEGREDO");
    expect(chamadas.find((c) => c.metodo === "POST" && c.caminho === "/tokens")!.corpo).toEqual({ nome: "Claude Desktop" });
    expect(await screen.findByText("Claude Desktop")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Pronto" }));
    expect(screen.queryByText("dion_pat_SEGREDO")).toBeNull();
    expect(screen.queryByTestId("token-novo")).toBeNull();
  });

  it("RevogarComConfirmacao: cancelar não chama; confirmar revoga e some da lista", async () => {
    const chamadas = servidor();
    await montar();
    await screen.findByText("James");
    await fireEvent.press(screen.getByRole("button", { name: "Revogar" }));
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Revogar" }));
    expect(screen.getByText(/Revogar "James"\?/)).toBeTruthy();
    const botoes = screen.getAllByRole("button", { name: "Revogar" });
    await fireEvent.press(botoes[botoes.length - 1]!);
    await waitFor(() => expect(screen.queryByText("James")).toBeNull());
    expect(chamadas.some((c) => c.metodo === "DELETE" && c.caminho === "/tokens/k1")).toBe(true);
  });
});
