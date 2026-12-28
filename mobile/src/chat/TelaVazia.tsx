import { useEffect, type ComponentProps } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { useCascata } from "../comum/Cascata";
import { REDUZIR } from "../comum/movimento";
import { RAIO, sombraCartao, useTema } from "../tema";
import { useEu } from "../dados/preferencias";

type NomeIcone = ComponentProps<typeof MaterialCommunityIcons>["name"];

// Sugestões da conversa nova: `prefixo` preenche o campo em vez de enviar.
export const SUGESTOES: { texto: string; icone: NomeIcone; prefixo?: string }[] = [
  { texto: "O que tenho para hoje?", icone: "calendar-today" },
  { texto: "Resumo da minha semana", icone: "chart-timeline-variant" },
  { texto: "Criar uma tarefa", icone: "plus-circle-outline", prefixo: "Criar tarefa: " },
  { texto: "O que concluí este mês?", icone: "check-all" },
];

// Logo com uma pulsação leve; com "reduzir movimento" fica parada.
function LogoPulsando() {
  const escala = useSharedValue(1);
  useEffect(() => {
    const c = { duration: 1400, easing: Easing.inOut(Easing.quad), reduceMotion: REDUZIR };
    escala.value = withRepeat(withSequence(withTiming(1.06, c), withTiming(1, c)), -1, false, undefined, REDUZIR);
  }, [escala]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  return (
    <Animated.View style={estilo}>
      <Image source={require("../../assets/splash.png")} style={{ width: 96, height: 96 }} resizeMode="contain" accessibilityIgnoresInvertColors />
    </Animated.View>
  );
}

export function TelaVazia({ aoEnviar, aoPreencher }: { aoEnviar: (texto: string) => void; aoPreencher: (texto: string) => void }) {
  const t = useTema();
  const primeiroNome = useEu().data?.nome?.trim().split(/\s+/)[0];
  const cascata = useCascata(true);
  return (
    <View style={{ alignItems: "center", paddingTop: 24, gap: 6 }}>
      <LogoPulsando />
      <Text style={{ color: t.texto, fontSize: 22, fontWeight: "700", marginTop: 12 }}>{primeiroNome ? `Olá, ${primeiroNome} 👋` : "Olá 👋"}</Text>
      <Text style={{ color: t.texto2, fontSize: 16, marginBottom: 20 }}>Como posso ajudar hoje?</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, width: "100%" }}>
        {SUGESTOES.map((s, i) => (
          <Animated.View key={s.texto} entering={cascata(i)} style={{ flexBasis: "47%", flexGrow: 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={s.texto}
              onPress={() => (s.prefixo ? aoPreencher(s.prefixo) : aoEnviar(s.texto))}
              style={({ pressed }) => ({
                minHeight: 96,
                padding: 14,
                gap: 10,
                borderRadius: RAIO,
                backgroundColor: t.fundo,
                opacity: pressed ? 0.7 : 1,
                ...sombraCartao(t),
              })}
            >
              <MaterialCommunityIcons name={s.icone} size={24} color={t.primaria} />
              <Text style={{ color: t.texto, fontSize: 14, fontWeight: "600" }}>{s.texto}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}
