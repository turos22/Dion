import { Text, View } from "react-native";
import { useOnline } from "../dados/leitura";
import { useTema } from "../tema";

export function AvisoOffline() {
  const online = useOnline();
  const t = useTema();
  if (online) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: t.superficieSuave, borderRadius: 10, padding: 8, marginBottom: 6 }}>
      <Text style={{ color: t.texto2, fontSize: 12 }}>Sem conexão. Mostrando os dados salvos.</Text>
    </View>
  );
}
