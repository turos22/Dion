import { Pressable, Text, View } from "react-native";
import { RAIO, useTema } from "../tema";

type Opcao = { valor: string; rotulo: string; acessivel?: string };

export function Opcoes({ titulo, opcoes, valor, onMudar, desabilitado }: { titulo: string; opcoes: Opcao[]; valor: string; onMudar: (v: string) => void; desabilitado?: boolean }) {
  const t = useTema();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.texto2, fontSize: 13 }}>{titulo}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={titulo} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {opcoes.map((o) => {
          const marcado = o.valor === valor;
          return (
            <Pressable
              key={o.valor}
              accessibilityRole="radio"
              accessibilityLabel={o.acessivel ?? o.rotulo}
              accessibilityState={{ checked: marcado, disabled: !!desabilitado }}
              disabled={desabilitado}
              onPress={() => onMudar(o.valor)}
              style={{ borderRadius: RAIO, borderWidth: 1, borderColor: marcado ? t.primaria : t.divisoria, backgroundColor: marcado ? t.primaria : t.fundo, paddingHorizontal: 10, paddingVertical: 6, opacity: desabilitado ? 0.6 : 1 }}
            >
              <Text style={{ color: marcado ? "#FFFFFF" : t.texto }}>{o.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
