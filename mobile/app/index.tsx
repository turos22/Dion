import { Redirect } from "expo-router";
import { useDion } from "../src/contexto";

export default function Inicial() {
  const { estado } = useDion();
  if (estado === "verificando") return null;
  return <Redirect href={estado === "autenticado" ? "/inicio" : "/entrar"} />;
}
