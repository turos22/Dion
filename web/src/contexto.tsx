import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { Sessao, criarCliente } from "@dion/api";
import type { Cache, Fila, Rede } from "@dion/offline";
import { iniciarSincronizacao } from "./offline/sincronizar";

export type Cliente = ReturnType<typeof criarCliente>;

export type Dependencias = {
  sessao: Sessao;
  cliente: Cliente;
  cache: Cache;
  fila: Fila;
  rede: Rede;
  queryClient: QueryClient;
};

export type EstadoSessao = "verificando" | "autenticado" | "anonimo";

type ValorDion = Dependencias & { estado: EstadoSessao; marcarAutenticado: () => void; marcarAnonimo: () => void };

const ContextoDion = createContext<ValorDion | null>(null);

export function DionProvider({ deps, children }: { deps: Dependencias; children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSessao>(() => (deps.sessao.acesso() ? "autenticado" : "verificando"));

  const logado = useRef(false);
  const marcarAutenticado = useCallback(() => {
    logado.current = true;
    setEstado("autenticado");
  }, []);

  const marcarAnonimo = useCallback(() => {
    logado.current = false;
    setEstado("anonimo");
  }, []);

  useEffect(() => {
    let cancelar: (() => void) | null = null;
    let ativo = true;
    const ouvir = () => {
      cancelar = deps.sessao.aoExpirar(() => setEstado("anonimo"));
    };
    if (deps.sessao.acesso()) ouvir();
    else {
      // "indisponivel" só ocorre com token de renovação guardado: segue autenticado lendo do cache.
      void deps.sessao.renovar().then((r) => {
        if (!ativo) return;
        ouvir();
        if (logado.current) return;
        setEstado(r === "expirada" ? "anonimo" : "autenticado");
      });
    }
    return () => {
      ativo = false;
      cancelar?.();
    };
  }, [deps.sessao]);

  useEffect(() => {
    if (estado !== "autenticado") return;
    return iniciarSincronizacao({ fila: deps.fila, rede: deps.rede, queryClient: deps.queryClient });
  }, [estado, deps.fila, deps.rede, deps.queryClient]);

  const valor = useMemo(() => ({ ...deps, estado, marcarAutenticado, marcarAnonimo }), [deps, estado, marcarAutenticado, marcarAnonimo]);

  return (
    <ContextoDion.Provider value={valor}>
      <QueryClientProvider client={deps.queryClient}>{children}</QueryClientProvider>
    </ContextoDion.Provider>
  );
}

export function useDion(): ValorDion {
  const v = useContext(ContextoDion);
  if (!v) throw new Error("useDion fora de DionProvider");
  return v;
}
