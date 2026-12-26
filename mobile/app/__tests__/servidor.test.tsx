import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as config from "../../src/config";
import { SERVIDOR_PADRAO, lerUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";

function responder(status: number, corpo: unknown) {
  return Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));
}

describe("PrimeiraAbertura", () => {
  it("sem URL gravada, a primeira tela é /entrar e usa o servidor padrão", async () => {
    const fetchMock = jest.fn((url: string) =>
      url.endsWith("/auth/entrar") ? responder(401, { codigo: "nao_autenticado", mensagem: "x" }) : responder(401, {}),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const r = await renderRouter(rotas());
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    await fireEvent.changeText(await screen.findByLabelText("E-mail"), "a@b.com");
    await fireEvent.changeText(screen.getByLabelText("Senha"), "segredo");
    await fireEvent.press(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeTruthy();
    const chamada = fetchMock.mock.calls.find((c) => c[0].endsWith("/auth/entrar"))!;
    expect(chamada[0]).toBe("https://dion.arthuroroscodev.online/api/v1/auth/entrar");
    expect(SERVIDOR_PADRAO).toBe("https://dion.arthuroroscodev.online");
  });

  it("a rota /servidor continua gravando a URL e segue para /entrar", async () => {
    const r = await renderRouter(rotas(), { initialUrl: "/servidor" });
    await fireEvent.changeText(await screen.findByLabelText("Endereço do servidor"), "https://dion.exemplo.com/");
    await fireEvent.press(screen.getByText("Continuar"));
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    expect(await lerUrlServidor()).toBe("https://dion.exemplo.com");
  });

  it("URL inválida mostra erro e fica em /servidor", async () => {
    const r = await renderRouter(rotas(), { initialUrl: "/servidor" });
    await fireEvent.changeText(await screen.findByLabelText("Endereço do servidor"), "http://exemplo.com");
    await fireEvent.press(screen.getByText("Continuar"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(r.getPathname()).toBe("/servidor");
  });

  it("falha na abertura mostra erro com Tentar de novo, que refaz a abertura", async () => {
    const original = config.armazemPadrao;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(config, "armazemPadrao").mockRejectedValueOnce(new Error("disco cheio"));
    globalThis.fetch = jest.fn(() => responder(401, {})) as unknown as typeof fetch;
    const r = await renderRouter(rotas());
    expect(await screen.findByText("Não foi possível abrir o aplicativo.")).toBeTruthy();
    jest.spyOn(config, "armazemPadrao").mockImplementation(original);
    await fireEvent.press(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    expect(screen.queryByText("Não foi possível abrir o aplicativo.")).toBeNull();
  });
});
