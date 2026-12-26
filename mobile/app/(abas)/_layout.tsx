import { Redirect, Tabs } from "expo-router";
import { View } from "react-native";
import { useDion } from "../../src/contexto";
import { useServidor } from "../../src/servidor";
import { useTema } from "../../src/tema";
import { useAplicarTema } from "../../src/dados/preferencias";

function Icone({ cor }: { cor: string }) {
  return <View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: cor }} />;
}

function AplicarTema() {
  useAplicarTema();
  return null;
}

function Abas() {
  const { estado } = useDion();
  const t = useTema();
  if (estado === "anonimo") return <Redirect href="/entrar" />;
  return (
    <>
      <AplicarTema />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: t.primaria,
          tabBarInactiveTintColor: t.texto2,
          tabBarStyle: { backgroundColor: t.fundo, borderTopColor: t.divisoria },
          tabBarLabelStyle: { fontSize: 11 },
          tabBarIcon: ({ focused }) => <Icone cor={focused ? t.primaria : t.superficieSuave} />,
        }}
      >
        <Tabs.Screen name="inicio" options={{ title: "Início" }} />
        <Tabs.Screen name="calendario" options={{ title: "Calendário" }} />
        <Tabs.Screen name="setores" options={{ title: "Setores" }} />
        <Tabs.Screen name="configuracoes" options={{ title: "Configurações" }} />
      </Tabs>
    </>
  );
}

export default function AbasLayout() {
  const { url } = useServidor();
  return url ? <Abas /> : <Redirect href="/servidor" />;
}
