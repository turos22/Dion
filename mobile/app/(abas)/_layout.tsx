import { Redirect } from "expo-router";
import { TopTabs as Tabs } from "expo-router/js-top-tabs";
import { useMovimentoReduzido } from "../../src/comum/movimento";
import { useDion } from "../../src/contexto";
import { useAplicarTema } from "../../src/dados/preferencias";
import { BarraAbas } from "../../src/comum/BarraAbas";
import { opcoesAbas } from "../../src/comum/abas";
import { useTema } from "../../src/tema";

function AplicarTema() {
  useAplicarTema();
  return null;
}

export default function AbasLayout() {
  const { estado } = useDion();
  const reduzido = useMovimentoReduzido();
  const t = useTema();
  if (estado === "anonimo") return <Redirect href="/entrar" />;
  return (
    <>
      <AplicarTema />
      {/* Abas num pager: deslizar para os lados troca de aba e a página acompanha o dedo. */}
      <Tabs
        tabBarPosition="bottom"
        tabBar={(props) => <BarraAbas {...props} />}
        style={{ backgroundColor: t.fundo2 }}
        screenOptions={opcoesAbas(t, reduzido)}
      >
        <Tabs.Screen name="inicio" options={{ title: "Início" }} />
        <Tabs.Screen name="calendario" options={{ title: "Calendário" }} />
        <Tabs.Screen name="chat" options={{ title: "Chat" }} />
        <Tabs.Screen name="rotinas" options={{ title: "Rotinas" }} />
        <Tabs.Screen name="setores" options={{ title: "Áreas" }} />
        <Tabs.Screen name="configuracoes" options={{ title: "Ajustes" }} />
      </Tabs>
    </>
  );
}
