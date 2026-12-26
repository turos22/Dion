import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { criarQueryClient } from "../dados/queryClient";
import { Sessao, criarCliente, type ArmazenamentoSessao } from "@dion/api";
import { abrirArmazemIdb, Cache, Fila, RedeNavegador } from "@dion/offline";
import { DionProvider, type Dependencias } from "../contexto";
import { rotas } from "../App";

export function armazenamentoFalso(inicial: string | null = null): ArmazenamentoSessao {
  let t = inicial;
  return {
    lerRenovacao: async () => t,
    gravarRenovacao: async (n) => {
      t = n;
    },
    limpar: async () => {
      t = null;
    },
  };
}

export function simularLargura(largura: number) {
  window.matchMedia = ((q: string) => {
    const max = /max-width:\s*(\d+)px/.exec(q);
    const matches = max ? largura <= Number(max[1]) : false;
    return {
      matches,
      media: q,
      onchange: null,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
}

export async function montar(caminho: string, fetchFn: typeof fetch, armazenamento = armazenamentoFalso(), bancoExistente?: Awaited<ReturnType<typeof abrirArmazemIdb>>, enviar: ConstructorParameters<typeof Fila>[1] = async () => "repetir", extras: Partial<Dependencias> = {}) {
  const sessao = new Sessao(armazenamento, "/api/v1", fetchFn);
  const cliente = criarCliente(sessao, "http://teste/api/v1", fetchFn);
  const banco = bancoExistente ?? (await abrirArmazemIdb(`teste-${crypto.randomUUID()}`));
  const deps = {
    sessao,
    cliente,
    cache: new Cache(banco),
    fila: new Fila(banco, enviar, () => crypto.randomUUID()),
    rede: new RedeNavegador(),
    queryClient: criarQueryClient({ retry: false }),
    ...extras,
  };
  const router = createMemoryRouter(rotas, { initialEntries: [caminho] });
  render(
    <DionProvider deps={deps}>
      <RouterProvider router={router} />
    </DionProvider>,
  );
  return { router, deps, banco };
}

export function resposta(status: number, corpo?: unknown): Response {
  return new Response(corpo === undefined ? null : JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });
}
