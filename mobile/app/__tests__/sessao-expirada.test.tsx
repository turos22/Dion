import { cleanup, fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";

const json = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

function todas() {
  return {
    ...rotas(),
    "(abas)/configuracoes": require("../(abas)/configuracoes"),
    "configuracoes/_layout": require("../configuracoes/_layout"),
    "configuracoes/senha": require("../configuracoes/senha"),
    "tarefa/_layout": require("../tarefa/_layout"),
    "tarefa/[id]": require("../tarefa/[id]"),
    "tarefa/nova": require("../tarefa/nova"),
    "setor/_layout": require("../setor/_layout"),
    "setor/[id]": require("../setor/[id]"),
  };
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe("Sessão expirada fora das abas", () => {
  beforeEach(async () => {
    await gravarUrlServidor("https://dion.exemplo.com");
    await SecureStore.setItemAsync("dion.renovacao", "r0");
    globalThis.fetch = jest.fn(async () => json(401, { codigo: "nao_autenticado", mensagem: "x" })) as unknown as typeof fetch;
  });

  it.each(["/configuracoes/senha", "/tarefa/t1", "/tarefa/nova", "/setor/s1"])("%s redireciona para /entrar", async (url) => {
    await renderRouter(todas(), { initialUrl: url });
    await waitFor(() => expect(screen).toHavePathname("/entrar"));
  });
});

describe("Subtela", () => {
  it("voltar sem histórico vai para /configuracoes", async () => {
    await gravarUrlServidor("https://dion.exemplo.com");
    await SecureStore.setItemAsync("dion.renovacao", "r0");
    globalThis.fetch = jest.fn(async (e: Request | string) => {
      const u = typeof e === "string" ? e : e.url;
      if (u.includes("/auth/renovar")) return json(200, { acesso: "a", renovacao: "r1" });
      if (u.includes("/eu")) return json(200, { id: "u1", nome: "Arthur", email: "a@b.com", tem_senha: true, google_vinculado: false });
      return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "07:00", tema: "sistema" });
    }) as unknown as typeof fetch;
    await renderRouter(todas(), { initialUrl: "/configuracoes/senha" });
    await fireEvent.press(await screen.findByLabelText("Voltar"));
    await waitFor(() => expect(screen).toHavePathname("/configuracoes"));
  });
});
