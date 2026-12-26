import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { criarQueryClient } from "./dados/queryClient";
import { Sessao, criarCliente, type ArmazenamentoSessao } from "@dion/api";
import { abrirArmazemIdb, Cache, Fila, RedeNavegador } from "@dion/offline";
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
    const banco = await abrirArmazemIdb(`t-${crypto.randomUUID()}`);
    render(
      <DionProvider
        deps={{
          sessao,
          cliente: criarCliente(sessao, "/api/v1", fetchFn),
          cache: new Cache(banco),
          fila: new Fila(banco, async () => "ok", () => crypto.randomUUID()),
          rede: new RedeNavegador(),
          queryClient: criarQueryClient({ retry: false }),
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

  it("DonoDiferente: fila de A, login como B -> fila e cache limpos e nada enviado", async () => {
    const fetchFn = vi.fn(async (e: Request | string) => {
      const url = new URL(typeof e === "string" ? e : e.url, "http://x");
      if (url.pathname.endsWith("/auth/renovar")) return new Response(JSON.stringify({ acesso: "a", renovacao: "r" }), { status: 200, headers: { "content-type": "application/json" } });
      if (url.pathname.endsWith("/eu")) return new Response(JSON.stringify({ id: "B" }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(null, { status: 500 });
    }) as unknown as typeof fetch;
    const armazenamento: ArmazenamentoSessao = { lerRenovacao: async () => "r0", gravarRenovacao: async () => {}, limpar: async () => {} };
    const sessao = new Sessao(armazenamento, "/api/v1", fetchFn);
    const banco = await abrirArmazemIdb(`t-${crypto.randomUUID()}`);
    const cache = new Cache(banco);
    const enviar = vi.fn(async () => "ok" as const);
    const fila = new Fila(banco, enviar, () => crypto.randomUUID());
    await cache.gravar("dono", "A");
    await cache.gravar("hoje", { x: 1 });
    await fila.adicionar("criar_tarefa", { nome: "da A" });
    render(
      <DionProvider deps={{ sessao, cliente: criarCliente(sessao, "http://teste/api/v1", fetchFn), cache, fila, rede: new RedeNavegador(), queryClient: criarQueryClient({ retry: false }) }}>
        <Sonda />
      </DionProvider>,
    );
    await waitFor(async () => expect((await cache.ler<string>("dono"))?.valor).toBe("B"));
    expect(await fila.listar()).toEqual([]);
    expect(await cache.ler("hoje")).toBeNull();
    expect(enviar).not.toHaveBeenCalled();
  });

  it("mesmo dono: fila preservada e enviada", async () => {
    const fetchFn = vi.fn(async (e: Request | string) => {
      const url = new URL(typeof e === "string" ? e : e.url, "http://x");
      if (url.pathname.endsWith("/auth/renovar")) return new Response(JSON.stringify({ acesso: "a", renovacao: "r" }), { status: 200, headers: { "content-type": "application/json" } });
      return new Response(JSON.stringify({ id: "A" }), { status: 200, headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    const armazenamento: ArmazenamentoSessao = { lerRenovacao: async () => "r0", gravarRenovacao: async () => {}, limpar: async () => {} };
    const sessao = new Sessao(armazenamento, "/api/v1", fetchFn);
    const banco = await abrirArmazemIdb(`t-${crypto.randomUUID()}`);
    const cache = new Cache(banco);
    const enviar = vi.fn(async () => "ok" as const);
    const fila = new Fila(banco, enviar, () => crypto.randomUUID());
    await cache.gravar("dono", "A");
    await fila.adicionar("criar_tarefa", { nome: "da A" });
    render(
      <DionProvider deps={{ sessao, cliente: criarCliente(sessao, "http://teste/api/v1", fetchFn), cache, fila, rede: new RedeNavegador(), queryClient: criarQueryClient({ retry: false }) }}>
        <Sonda />
      </DionProvider>,
    );
    await waitFor(() => expect(enviar).toHaveBeenCalledTimes(1));
  });
});
