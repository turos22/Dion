import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import { lerUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";

describe("PrimeiraAbertura", () => {
  it("sem URL configurada, a primeira tela é /servidor", async () => {
    const r = await renderRouter(rotas());
    await waitFor(() => expect(r.getPathname()).toBe("/servidor"));
    expect(await screen.findByText("Endereço do servidor")).toBeTruthy();
  });

  it("grava a URL e segue para /entrar", async () => {
    const r = await renderRouter(rotas());
    await fireEvent.changeText(await screen.findByLabelText("Endereço do servidor"), "https://dion.exemplo.com/");
    await fireEvent.press(screen.getByText("Continuar"));
    await waitFor(() => expect(r.getPathname()).toBe("/entrar"));
    expect(await lerUrlServidor()).toBe("https://dion.exemplo.com");
  });

  it("URL inválida mostra erro e fica em /servidor", async () => {
    const r = await renderRouter(rotas());
    await fireEvent.changeText(await screen.findByLabelText("Endereço do servidor"), "http://exemplo.com");
    await fireEvent.press(screen.getByText("Continuar"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(r.getPathname()).toBe("/servidor");
  });
});
