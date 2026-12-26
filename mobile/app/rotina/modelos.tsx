import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { IconeRotina } from "../../src/rotinas/CartaoRotina";
import { GRUPOS_MODELOS } from "../../src/rotinas/modelos";
import { TelaRotina } from "../../src/rotinas/TelaRotina";
import { RAIO, sombraCartao, useTema } from "../../src/tema";

export default function Modelos() {
  const t = useTema();
  const router = useRouter();
  return (
    <TelaRotina titulo="Modelos">
      {GRUPOS_MODELOS.map((g) => (
        <View key={g.nome} style={{ gap: 8 }}>
          <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 17, fontWeight: "700" }}>{g.nome}</Text>
          <View style={[{ backgroundColor: t.fundo, borderRadius: RAIO, overflow: "hidden" }, sombraCartao(t)]}>
            {g.modelos.map((m, i) => (
              <Pressable
                key={m.nome}
                accessibilityRole="button"
                accessibilityLabel={m.nome}
                onPress={() => router.push({ pathname: "/rotina/nova", params: { modelo: m.nome } })}
                style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderTopWidth: i === 0 ? 0 : 1, borderColor: t.divisoria }}
              >
                <IconeRotina rotina={{ icone: m.icone, cor: null }} tamanho={36} />
                <Text style={{ color: t.texto, fontSize: 15, flex: 1 }}>{m.nome}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </TelaRotina>
  );
}
