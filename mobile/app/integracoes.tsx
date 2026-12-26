import { Redirect, useLocalSearchParams } from "expo-router";

// Destino do retorno do OAuth (dion://integracoes?google=...). Sem esta rota o expo-router
// mostra "Unmatched Route" quando o Android reabre o app pelo deep link.
export default function VoltaIntegracoes() {
  const { google } = useLocalSearchParams<{ google?: string }>();
  return <Redirect href={{ pathname: "/configuracoes/integracoes", params: google ? { google } : {} }} />;
}
