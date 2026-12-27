import { useEffect, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type EntryAnimationsValues, type ExitAnimationsValues } from "react-native-reanimated";
import { useTema } from "../tema";
import { DURACAO_TOQUE, REDUZIR, transicaoLista } from "./movimento";

const CONFIG = { duration: DURACAO_TOQUE, reduceMotion: REDUZIR };

// Conteúdo da seção abre crescendo da altura 0 até a altura real...
function abrir(v: EntryAnimationsValues) {
  "worklet";
  return {
    initialValues: { height: 0, opacity: 0 },
    animations: { height: withTiming(v.targetHeight, CONFIG), opacity: withTiming(1, CONFIG) },
  };
}

// ...e fecha encolhendo até 0.
function fechar(v: ExitAnimationsValues) {
  "worklet";
  return {
    initialValues: { height: v.currentHeight, opacity: 1 },
    animations: { height: withTiming(0, CONFIG), opacity: withTiming(0, CONFIG) },
  };
}

// Título de seção "Título (n)"; com filhos, vira recolhível com seta ˄/˅.
export function Secao({
  titulo, contagem, variante, cor, children, inicialAberta = true,
}: { titulo: string; contagem: number; variante?: "atrasada"; cor?: string; children?: ReactNode; inicialAberta?: boolean }) {
  const t = useTema();
  const [aberta, setAberta] = useState(inicialAberta);
  const corTexto = cor ?? (variante === "atrasada" ? t.atrasada : t.texto);
  const recolhivel = children !== undefined;
  const giro = useSharedValue(aberta ? 180 : 0);
  useEffect(() => {
    giro.value = withTiming(aberta ? 180 : 0, CONFIG);
  }, [aberta, giro]);
  const estiloSeta = useAnimatedStyle(() => ({ transform: [{ rotate: `${giro.value}deg` }] }));
  const conteudo = (
    <>
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "700", color: corTexto, flex: 1 }}>
        {`${titulo} (${contagem})`}
      </Text>
      {recolhivel && (
        <Animated.View testID={`seta-${titulo}`} style={estiloSeta}>
          <MaterialCommunityIcons name="chevron-down" size={22} color={t.texto2} />
        </Animated.View>
      )}
    </>
  );
  const estilo = { flexDirection: "row" as const, alignItems: "center" as const, minHeight: 44, marginTop: 8 };
  return (
    <Animated.View testID={`secao-${titulo}`} layout={transicaoLista}>
      {recolhivel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${titulo}, ${contagem}`}
          accessibilityState={{ expanded: aberta }}
          onPress={() => setAberta((a) => !a)}
          style={estilo}
        >
          {conteudo}
        </Pressable>
      ) : (
        <View style={estilo}>{conteudo}</View>
      )}
      {recolhivel && aberta && (
        <Animated.View entering={abrir} exiting={fechar} style={{ overflow: "hidden" }}>
          {children}
        </Animated.View>
      )}
    </Animated.View>
  );
}
