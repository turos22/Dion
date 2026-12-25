import { AppState } from "react-native";
import type { QueryClient } from "@tanstack/react-query";
import type { Cache, Fila, FonteRede } from "@dion/offline";
import { garantirDono, iniciarSincronizacao, type Cliente, type Sincronizacao } from "@dion/nucleo";
import { CHAVES_TAREFAS } from "./dados/chaves";

type Opcoes = {
  cliente: Cliente;
  cache: Cache;
  fila: Fila;
  rede: FonteRede;
  queryClient: QueryClient;
  aoAtivar?: (fn: () => void) => () => void;
  intervaloMs?: number;
};

export function ouvirAppAtivo(fn: () => void): () => void {
  const s = AppState.addEventListener("change", (estado) => {
    if (estado === "active") fn();
  });
  return () => s.remove();
}

export function iniciarSincronizacaoDion({ cliente, cache, fila, rede, queryClient, aoAtivar = ouvirAppAtivo, intervaloMs }: Opcoes): Sincronizacao {
  let ativo = true;
  let sinc: Sincronizacao | null = null;
  let cancelarRede: (() => void) | null = null;

  const verificar = async () => {
    try {
      await garantirDono(cliente, cache, fila);
    } catch {
      if (!ativo) return;
      cancelarRede = rede.aoMudar((online) => {
        if (!online) return;
        cancelarRede?.();
        cancelarRede = null;
        void verificar();
      });
      return;
    }
    if (!ativo) return;
    sinc = iniciarSincronizacao({
      fila,
      rede,
      intervaloMs,
      aoEnviar: ({ aposReconexao }) =>
        Promise.all([...CHAVES_TAREFAS, ...(aposReconexao ? ["preferencias"] : [])].map((k) => queryClient.invalidateQueries({ queryKey: [k] }))),
    });
  };
  void verificar();
  const cancelarApp = aoAtivar(() => void sinc?.agora());

  return {
    parar: () => {
      ativo = false;
      cancelarRede?.();
      cancelarApp();
      sinc?.parar();
    },
    agora: async () => {
      await sinc?.agora();
    },
    emCurso: () => sinc?.emCurso() ?? Promise.resolve(),
  };
}
