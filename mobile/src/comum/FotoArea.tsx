import { useState } from "react";
import { Image, View } from "react-native";
import { useDion } from "../contexto";
import { urlFoto } from "../dados/fotos";
import type { Setor } from "../dados/setores";

export function FotoArea({ setor, cor, uriLocal }: { setor: Setor; cor: string; uriLocal?: string | null }) {
  const { baseUrl, sessao } = useDion();
  const [falhou, setFalhou] = useState<string | null>(null);
  const remota = urlFoto(baseUrl, setor);
  if (uriLocal) {
    return <Image testID="previa-foto" source={{ uri: uriLocal }} style={{ width: "100%", aspectRatio: 16 / 9 }} resizeMode="cover" />;
  }
  if (!remota || falhou === remota) return <View testID={`faixa-area-${setor.id}`} style={{ height: 8, backgroundColor: cor }} />;
  const acesso = sessao.acesso();
  return (
    <Image
      testID={`foto-area-${setor.id}`}
      source={{ uri: remota, headers: acesso ? { Authorization: `Bearer ${acesso}` } : undefined }}
      style={{ width: "100%", aspectRatio: 16 / 9 }}
      resizeMode="cover"
      onError={() => setFalhou(remota)}
      accessibilityIgnoresInvertColors
    />
  );
}
