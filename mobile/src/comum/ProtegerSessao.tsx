import { Redirect, Stack } from "expo-router";
import { useDion } from "../contexto";

export function ProtegerSessao() {
  const { estado } = useDion();
  if (estado === "anonimo") return <Redirect href="/entrar" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
