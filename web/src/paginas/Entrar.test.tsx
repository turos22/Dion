import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { montar, resposta, simularLargura } from "../testes/montar";

function preencher() {
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "a@b.com" } });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "segredo" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("Entrar", () => {
  it("EntrarErro: 401 nao_autenticado mostra mensagem em pt-BR", async () => {
    const fetchFn = vi.fn(async () => resposta(401, { codigo: "nao_autenticado", mensagem: "x" }));
    await montar("/entrar", fetchFn as unknown as typeof fetch);
    preencher();
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "E-mail ou senha incorretos.");
  });

  it("EntrarErro: limite_tentativas", async () => {
    const fetchFn = vi.fn(async () => resposta(429, { codigo: "limite_tentativas", mensagem: "x" }));
    await montar("/entrar", fetchFn as unknown as typeof fetch);
    preencher();
    expect(await screen.findByText("Muitas tentativas. Tente de novo em alguns minutos.")).toBeTruthy();
  });

  it("EntrarSucesso: redireciona para /", async () => {
    simularLargura(1200);
    const fetchFn = vi.fn(async () => resposta(200, { acesso: "a1", renovacao: "r1" }));
    const { router } = await montar("/entrar", fetchFn as unknown as typeof fetch);
    preencher();
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/auth/entrar");
    expect(JSON.parse(init.body as string)).toEqual({ email: "a@b.com", senha: "segredo" });
  });

  it("sem VITE_GOOGLE_CLIENT_ID não mostra o botão do Google", async () => {
    await montar("/entrar", vi.fn() as unknown as typeof fetch);
    await screen.findByLabelText("E-mail");
    expect(screen.queryByText("Entrar com Google")).toBeNull();
  });
});

describe("Entrar no desktop", () => {
  it("esconde o botão do Google mesmo com VITE_GOOGLE_CLIENT_ID", async () => {
    vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "cid");
    vi.doMock("../desktop", async (orig) => ({ ...(await orig<typeof import("../desktop")>()), ehDesktop: () => true }));
    vi.resetModules();
    const { montar: montarNovo } = await import("../testes/montar");
    await montarNovo("/entrar", vi.fn() as unknown as typeof fetch);
    await screen.findByLabelText("E-mail");
    expect(screen.queryByLabelText("Entrar com Google")).toBeNull();
    vi.doUnmock("../desktop");
    vi.unstubAllEnvs();
  });
});
