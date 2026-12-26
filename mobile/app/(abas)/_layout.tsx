import { Redirect, Tabs } from "expo-router";
import { useDion } from "../../src/contexto";
import { useAplicarTema } from "../../src/dados/preferencias";
import { BarraAbas } from "../../src/comum/BarraAbas";

function AplicarTema() {
  useAplicarTema();
  return null;
}

export default function AbasLayout() {
  const { estado } = useDion();
  if (estado === "anonimo") return <Redirect href="/entrar" />;
  return (
    <>
      <AplicarTema />
      <Tabs tabBar={(props) => <BarraAbas {...props} />} screenOptions={{ headerShown: false }}>
        <Tabs.Screen name="inicio" options={{ title: "Início" }} />
        <Tabs.Screen name="calendario" options={{ title: "Calendário" }} />
        <Tabs.Screen name="rotinas" options={{ title: "Rotinas" }} />
        <Tabs.Screen name="setores" options={{ title: "Áreas" }} />
        <Tabs.Screen name="configuracoes" options={{ title: "Ajustes" }} />
      </Tabs>
    </>
  );
}
