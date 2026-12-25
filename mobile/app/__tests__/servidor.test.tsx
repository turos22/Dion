import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as config from "../../src/config";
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

  it("falha na abertura mostra erro com Tentar de novo, que refaz a abertura", async () => {
    const original = config.armazemPadrao;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    jest.spyOn(config, "armazemPadrao").mockRejectedValueOnce(new Error("disco cheio"));
    const r = await renderRouter(rotas());
    expect(await screen.findByText("Não foi possível abrir o aplicativo.")).toBeTruthy();
    jest.spyOn(config, "armazemPadrao").mockImplementation(original);
    await fireEvent.press(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(r.getPathname()).toBe("/servidor"));
    expect(screen.queryByText("Não foi possível abrir o aplicativo.")).toBeNull();
  });
});
