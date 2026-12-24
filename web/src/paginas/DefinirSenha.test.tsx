import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { montar, resposta } from "../testes/montar";

function preencher(senha: string, confirmar: string) {
  fireEvent.change(screen.getByLabelText("Nova senha"), { target: { value: senha } });
  fireEvent.change(screen.getByLabelText("Confirmar senha"), { target: { value: confirmar } });
  fireEvent.click(screen.getByRole("button", { name: "Salvar senha" }));
}

describe("DefinirSenha", () => {
  it("tira o token da URL e ainda envia o token original", async () => {
    const corpos: unknown[] = [];
    const fetchFn = vi.fn(async (e: Request | string) => {
      if (e instanceof Request) {
        corpos.push({ url: e.url, corpo: await e.json() });
        return new Response(null, { status: 204 });
      }
      return resposta(401, { codigo: "nao_autenticado", mensagem: "x" });
    });
    const { router } = await montar("/redefinir-senha?token=abc", fetchFn as unknown as typeof fetch);
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(router.state.location.pathname).toBe("/redefinir-senha");
    expect(screen.getByRole("heading", { name: "Redefinir senha" })).toBeTruthy();
    preencher("nova123", "nova123");
    expect(await screen.findByText("Senha definida.")).toBeTruthy();
    expect(corpos).toEqual([{ url: "http://teste/api/v1/auth/senha/definir", corpo: { token: "abc", senha: "nova123" } }]);
  });

  it("senhas diferentes mostram erro e não enviam", async () => {
    const fetchFn = vi.fn(async () => resposta(401, {}));
    await montar("/definir-senha?token=abc", fetchFn as unknown as typeof fetch);
    await screen.findByLabelText("Nova senha");
    const antes = fetchFn.mock.calls.length;
    preencher("a", "b");
    expect((await screen.findByRole("alert")).textContent).toBe("As senhas não conferem.");
    expect(fetchFn.mock.calls.length).toBe(antes);
  });

  it("sem token mostra link inválido", async () => {
    await montar("/definir-senha", vi.fn() as unknown as typeof fetch);
    expect((await screen.findByRole("alert")).textContent).toBe("Link inválido: falta o token.");
  });
});
