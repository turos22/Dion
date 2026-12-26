import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";

function responder(status: number, corpo: unknown) {
  return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));
}

describe("Entrar", () => {
  beforeEach(async () => {
    await gravarUrlServidor("https://dion.exemplo.com");
  });

  it("EntrarErro: 401 nao_autenticado mostra o texto do web", async () => {
    const fetchMock = jest.fn((url: string) =>
      url.endsWith("/auth/entrar") ? responder(401, { codigo: "nao_autenticado", mensagem: "x" }) : responder(401, {}),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const r = await renderRouter(rotas());
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), " a@b.com ");
    await fireEvent.changeText(screen.getByLabelText("Senha"), "segredo");
    await fireEvent.press(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeTruthy();
    const chamada = fetchMock.mock.calls.find((c) => c[0].endsWith("/auth/entrar"))!;
    expect(chamada[0]).toBe("https://dion.exemplo.com/api/v1/auth/entrar");
  });

  it("login ok vai para as abas", async () => {
    globalThis.fetch = jest.fn((url: string) =>
      url.endsWith("/auth/entrar") ? responder(200, { acesso: "a", renovacao: "r" }) : responder(401, {}),
    ) as unknown as typeof fetch;
    const r = await renderRouter(rotas());
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), "a@b.com");
    await fireEvent.changeText(screen.getByLabelText("Senha"), "segredo");
    await fireEvent.press(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(r.getPathname()).toBe("/inicio"));
  });
});
