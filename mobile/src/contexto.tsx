import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Sessao, criarCliente } from "@dion/api";
import { Cache, Fila, type Armazem, type FonteRede } from "@dion/offline";
import { criarEnviar, garantirDono, iniciarSincronizacao, type Sincronizacao } from "@dion/nucleo";
import { armazenamentoSecureStore } from "./adaptadores/sessao";
import { gerarId } from "./adaptadores/id";
import { RedeNativa } from "./adaptadores/rede";
import { CHAVES_TAREFAS } from "./dados/chaves";
import { criarQueryClient } from "./queryClient";

export type Cliente = ReturnType<typeof criarCliente>;

export type Dependencias = {
  sessao: Sessao;
  cliente: Cliente;
  cache: Cache;
  fila: Fila;
  rede: FonteRede;
  queryClient: QueryClient;
};

export type EstadoSessao = "verificando" | "autenticado" | "anonimo";

type ValorDion = Dependencias & {
  estado: EstadoSessao;
  marcarAutenticado: () => void;
  marcarAnonimo: () => void;
  sincronizarAgora: () => Promise<void>;
  encerrarSincronizacao: () => Promise<void>;
};

const ESPERA_ENCERRAR_MS = 5000;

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

  const sincronizacao = useRef<Sincronizacao | null>(null);

  useEffect(() => {
    if (estado !== "autenticado") return;
    let ativo = true;
    let cancelarRede: (() => void) | null = null;
    const verificar = async () => {
      try {
        await garantirDono(deps.cliente, deps.cache, deps.fila);
      } catch {
        if (!ativo) return;
        cancelarRede = deps.rede.aoMudar((online) => {
          if (!online) return;
          cancelarRede?.();
          void verificar();
        });
        return;
      }
      if (!ativo) return;
      sincronizacao.current = iniciarSincronizacao({
        fila: deps.fila,
        rede: deps.rede,
        aoEnviar: ({ aposReconexao }) =>
          Promise.all([...CHAVES_TAREFAS, ...(aposReconexao ? ["preferencias"] : [])].map((k) => deps.queryClient.invalidateQueries({ queryKey: [k] }))),
      });
    };
    void verificar();
    return () => {
      ativo = false;
      cancelarRede?.();
      sincronizacao.current?.parar();
      sincronizacao.current = null;
    };
  }, [estado, deps.cliente, deps.cache, deps.fila, deps.rede, deps.queryClient]);

  const sincronizarAgora = useCallback(async () => {
    await sincronizacao.current?.agora();
  }, []);

  const encerrarSincronizacao = useCallback(async () => {
    const atual = sincronizacao.current;
    if (!atual) return;
    atual.parar();
    let t: ReturnType<typeof setTimeout>;
    await Promise.race([atual.emCurso(), new Promise((r) => (t = setTimeout(r, ESPERA_ENCERRAR_MS)))]);
    clearTimeout(t!);
  }, []);

  const valor = useMemo(
    () => ({ ...deps, estado, marcarAutenticado, marcarAnonimo, sincronizarAgora, encerrarSincronizacao }),
    [deps, estado, marcarAutenticado, marcarAnonimo, sincronizarAgora, encerrarSincronizacao],
  );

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

export function criarDependencias(url: string, armazem: Armazem, opcoes: { retry?: boolean | number } = {}): Dependencias {
  const baseUrl = `${url}/api/v1`;
  const sessao = new Sessao(armazenamentoSecureStore, baseUrl);
  const cliente = criarCliente(sessao, baseUrl);
  return {
    sessao,
    cliente,
    cache: new Cache(armazem),
    fila: new Fila(armazem, criarEnviar(cliente), gerarId),
    rede: new RedeNativa(),
    queryClient: criarQueryClient(opcoes.retry === undefined ? undefined : opcoes),
  };
}
