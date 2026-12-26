import { Redirect } from "expo-router";
import { useDion } from "../src/contexto";
import { useServidor } from "../src/servidor";

function PorSessao() {
  const { estado } = useDion();
  if (estado === "verificando") return null;
  return <Redirect href={estado === "autenticado" ? "/inicio" : "/entrar"} />;
}

export default function Inicial() {
  const { url } = useServidor();
  return url ? <PorSessao /> : <Redirect href="/servidor" />;
}
