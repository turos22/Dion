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
              style={{ borderRadius: RAIO, borderWidth: 1, borderColor: marcado ? t.primariaTexto : t.divisoria, backgroundColor: marcado ? t.primariaTexto : t.fundo, paddingHorizontal: 12, minHeight: 44, justifyContent: "center", opacity: desabilitado ? 0.6 : 1 }}
            >
              <Text style={{ color: marcado ? t.sobrePrimaria : t.texto }}>{o.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
