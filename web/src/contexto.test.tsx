import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { Sessao, criarCliente, type ArmazenamentoSessao } from "@dion/api";
import { abrirBanco, Cache, Fila, Rede } from "@dion/offline";
import { DionProvider, useDion } from "./contexto";

function Sonda() {
  const { estado, marcarAutenticado } = useDion();
  return (
    <>
      <p>{estado}</p>
      <button onClick={marcarAutenticado}>marcar</button>
    </>
  );
}

describe("DionProvider", () => {
  it("ignora o resultado da renovação inicial se o login já marcou autenticado", async () => {
    let liberar!: (v: string | null) => void;
    const armazenamento: ArmazenamentoSessao = {
      lerRenovacao: () => new Promise((r) => (liberar = r)),
      gravarRenovacao: async () => {},
      limpar: async () => {},
    };
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const sessao = new Sessao(armazenamento, "/api/v1", fetchFn);
    const banco = await abrirBanco(`t-${crypto.randomUUID()}`);
    render(
      <DionProvider
        deps={{
          sessao,
          cliente: criarCliente(sessao, "/api/v1", fetchFn),
          cache: new Cache(banco),
          fila: new Fila(banco, async () => "ok"),
          rede: new Rede(),
          queryClient: new QueryClient({ defaultOptions: { queries: { networkMode: "always" } } }),
        }}
      >
        <Sonda />
      </DionProvider>,
    );
    expect(screen.getByText("verificando")).toBeTruthy();
    act(() => screen.getByRole("button").click());
    await act(async () => liberar(null));
    expect(screen.getByText("autenticado")).toBeTruthy();
  });
});
