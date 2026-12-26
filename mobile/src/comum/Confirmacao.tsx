import { Modal, Pressable, Text, View } from "react-native";
import { RAIO, useTema } from "../tema";

type Props = { titulo: string; itens: string[]; onConfirmar: () => void; onCancelar: () => void; textoConfirmar?: string };

export function Confirmacao({ titulo, itens, onConfirmar, onCancelar, textoConfirmar = "Confirmar" }: Props) {
  const t = useTema();
  return (
    <Modal transparent animationType="fade" onRequestClose={onCancelar}>
      <View style={{ flex: 1, backgroundColor: "rgba(15,23,42,0.5)", justifyContent: "center", padding: 24 }}>
        <View accessibilityViewIsModal style={{ backgroundColor: t.fundo, borderRadius: RAIO + 4, padding: 20, gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 17, fontWeight: "700" }}>
            {titulo}
          </Text>
          {itens.map((i) => (
            <Text key={i} style={{ color: t.texto2 }}>
              {i}
            </Text>
          ))}
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 12, marginTop: 8 }}>
            <Pressable accessibilityRole="button" onPress={onCancelar} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 14 }}>
              <Text style={{ color: t.texto2, fontWeight: "600" }}>Cancelar</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onConfirmar}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: RAIO, backgroundColor: t.primariaTexto }}
            >
              <Text style={{ color: t.sobrePrimaria, fontWeight: "600" }}>{textoConfirmar}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
