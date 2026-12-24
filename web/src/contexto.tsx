import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { Sessao, criarCliente } from "@dion/api";
import type { Cache, Fila, Rede } from "@dion/offline";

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

type ValorDion = Dependencias & { estado: EstadoSessao; marcarAutenticado: () => void };

const ContextoDion = createContext<ValorDion | null>(null);

export function DionProvider({ deps, children }: { deps: Dependencias; children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSessao>(() => (deps.sessao.acesso() ? "autenticado" : "verificando"));

  useEffect(() => {
    let ativo = true;
    deps.sessao.aoExpirar(() => {
      if (ativo) setEstado("anonimo");
    });
    if (!deps.sessao.acesso()) {
      // "indisponivel" só ocorre com token de renovação guardado: segue autenticado lendo do cache.
      void deps.sessao.renovar().then((r) => {
        if (ativo) setEstado(r === "expirada" ? "anonimo" : "autenticado");
      });
    }
    return () => {
      ativo = false;
    };
  }, [deps.sessao]);

  const valor = useMemo(() => ({ ...deps, estado, marcarAutenticado: () => setEstado("autenticado") }), [deps, estado]);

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
