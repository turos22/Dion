import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";

const renovacaoOk = () =>
  vi.fn(async () => resposta(200, { acesso: "a1", renovacao: "r2" })) as unknown as typeof fetch;

describe("Casca", () => {
  it("CascaResponsiva: 375px mostra abas embaixo com 4 itens", async () => {
    simularLargura(375);
    await montar("/calendario", renovacaoOk(), armazenamentoFalso("r1"));
    const abas = await screen.findByRole("navigation", { name: "Abas" });
    const links = within(abas).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["Início", "Calendário", "Setores", "Configurações"]);
    expect(within(abas).getByRole("link", { name: "Calendário" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("navigation", { name: "Barra lateral" })).toBeNull();
  });

  it("CascaResponsiva: 1200px mostra barra lateral", async () => {
    simularLargura(1200);
    await montar("/", renovacaoOk(), armazenamentoFalso("r1"));
    const lateral = await screen.findByRole("navigation", { name: "Barra lateral" });
    expect(within(lateral).getAllByRole("link")).toHaveLength(4);
    expect(screen.queryByRole("navigation", { name: "Abas" })).toBeNull();
  });

  it("RotaProtegida: sem sessão /calendario vai para /entrar", async () => {
    simularLargura(1200);
    const { router } = await montar("/calendario", vi.fn() as unknown as typeof fetch);
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
    expect(await screen.findByLabelText("E-mail")).toBeTruthy();
  });

  it("aoExpirar leva para /entrar", async () => {
    simularLargura(1200);
    const fetchFn = vi.fn(async () => resposta(200, { acesso: "a1", renovacao: "r2" }));
    const { router, deps } = await montar("/setores", fetchFn as unknown as typeof fetch, armazenamentoFalso("r1"));
    await screen.findByRole("navigation", { name: "Barra lateral" });
    fetchFn.mockImplementation(async () => resposta(401, { codigo: "nao_autenticado", mensagem: "x" }));
    await deps.sessao.renovar();
    await waitFor(() => expect(router.state.location.pathname).toBe("/entrar"));
  });
});
