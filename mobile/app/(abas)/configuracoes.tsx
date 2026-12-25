import { Text, View } from "react-native";
import { useTema } from "../../src/tema";

export default function Tela() {
  const t = useTema();
  return (
    <View style={{ flex: 1, backgroundColor: t.fundo, padding: 24 }}>
      <Text style={{ color: t.texto, fontSize: 20, fontWeight: "600" }}>Configurações</Text>
    </View>
  );
}
