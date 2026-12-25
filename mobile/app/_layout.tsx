import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Slot } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { DionProvider, criarDependencias } from "../src/contexto";
import { armazemPadrao, lerUrlServidor } from "../src/config";
import { ContextoServidor } from "../src/servidor";
import type { ArmazemSqlite } from "../src/adaptadores/sqlite";
import { configurarExibicao } from "../src/notificacoes/agendar";

configurarExibicao();

function ComDependencias({ url, armazem, children }: { url: string; armazem: ArmazemSqlite; children: ReactNode }) {
  const deps = useMemo(() => criarDependencias(url, armazem), [url, armazem]);
  return <DionProvider deps={deps}>{children}</DionProvider>;
}

export default function RaizLayout() {
  const [inicio, setInicio] = useState<{ armazem: ArmazemSqlite; url: string | null } | null>(null);

  useEffect(() => {
    let ativo = true;
    void armazemPadrao().then(async (armazem) => {
      const url = await lerUrlServidor(armazem);
      if (ativo) setInicio({ armazem, url });
    });
    return () => {
      ativo = false;
    };
  }, []);

  const servidor = useMemo(
    () => ({ url: inicio?.url ?? null, definir: (url: string) => setInicio((i) => (i ? { ...i, url } : i)) }),
    [inicio],
  );

  if (!inicio) return null;
  return (
    <ContextoServidor.Provider value={servidor}>
      <StatusBar style="auto" />
      {inicio.url ? (
        <ComDependencias url={inicio.url} armazem={inicio.armazem}>
          <Slot />
        </ComDependencias>
      ) : (
        <Slot />
      )}
    </ContextoServidor.Provider>
  );
}
