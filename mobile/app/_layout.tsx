import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { DionProvider, criarDependencias } from "../src/contexto";
import { armazemPadrao, lerUrlServidor } from "../src/config";
import { ContextoServidor } from "../src/servidor";
import type { ArmazemSqlite } from "../src/adaptadores/sqlite";
import { configurarExibicao } from "../src/notificacoes/agendar";
import { Botao } from "../src/comum/Botao";
import { PaperProvider } from "react-native-paper";
import { useTema, useTemaPaper } from "../src/tema";

configurarExibicao();
// Fade de saída do splash 50% mais longo que o padrão (400 ms). No Android só `duration` vale;
// o splash continua sumindo sozinho assim que o app monta.
SplashScreen.setOptions({ duration: 600 });

function ComDependencias({ url, armazem, children }: { url: string; armazem: ArmazemSqlite; children: ReactNode }) {
  const deps = useMemo(() => criarDependencias(url, armazem), [url, armazem]);
  return <DionProvider deps={deps}>{children}</DionProvider>;
}

function ErroAbertura({ aoTentar }: { aoTentar: () => void }) {
  const t = useTema();
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 16, backgroundColor: t.fundo2 }}>
      <Text accessibilityRole="alert" style={{ color: t.texto, fontSize: 18, fontWeight: "700" }}>
        Não foi possível abrir o aplicativo.
      </Text>
      <Botao texto="Tentar de novo" aoTocar={aoTentar} />
    </View>
  );
}

export default function RaizLayout() {
  const [inicio, setInicio] = useState<{ armazem: ArmazemSqlite; url: string } | null>(null);

  const [falhou, setFalhou] = useState(false);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const armazem = await armazemPadrao();
        const url = await lerUrlServidor(armazem);
        if (ativo) setInicio({ armazem, url });
      } catch (e) {
        console.error("falha ao iniciar o aplicativo", e);
        if (ativo) setFalhou(true);
      }
    })();
    return () => {
      ativo = false;
    };
  }, [tentativa]);

  const temaPaper = useTemaPaper();
  const servidor = useMemo(
    () => ({ url: inicio?.url ?? null, definir: (url: string) => setInicio((i) => (i ? { ...i, url } : i)) }),
    [inicio],
  );

  if (!inicio) {
    return falhou ? (
      <ErroAbertura
        aoTentar={() => {
          setFalhou(false);
          setTentativa((n) => n + 1);
        }}
      />
    ) : null;
  }
  return (
    <PaperProvider theme={temaPaper}>
      <ContextoServidor.Provider value={servidor}>
        <StatusBar style="auto" />
        <ComDependencias url={inicio.url} armazem={inicio.armazem}>
          <Stack screenOptions={{ headerShown: false }} />
        </ComDependencias>
      </ContextoServidor.Provider>
    </PaperProvider>
  );
}
