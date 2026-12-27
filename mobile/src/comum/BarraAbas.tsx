import { useEffect, useState, type ComponentProps } from "react";
import { Animated as AnimatedRN, Pressable, StyleSheet, Text, View } from "react-native";
import type { MaterialTopTabBarProps } from "expo-router/js-top-tabs";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useTema } from "../tema";
import { REDUZIR } from "./movimento";

type PropsBarra = MaterialTopTabBarProps;
type NomeIcone = ComponentProps<typeof MaterialCommunityIcons>["name"];

export const ICONES_ABAS: Record<string, NomeIcone> = {
  inicio: "home-variant-outline",
  calendario: "calendar-month-outline",
  rotinas: "sprout",
  setores: "view-grid-outline",
  configuracoes: "cog-outline",
};

const ALTURA = 64;
const MARGEM = 12;
const FAB = 56;
const VAO_FAB = 12;
// Espaço que o conteúdo das abas deixa livre no rodapé para não ficar atrás da barra nem do FAB.
export function useEspacoAbas(): number {
  return useSafeAreaInsets().bottom + ALTURA + MARGEM + 16 + FAB + VAO_FAB;
}

// Distância do FAB até a base da tela: logo acima da barra flutuante, sem sobrepor.
export function useBaseFab(): number {
  return useSafeAreaInsets().bottom + MARGEM + ALTURA + VAO_FAB;
}

const RESPIRO = 6;
// Pílula desliza sem inércia: curva que só desacelera, sem overshoot.
const DESLIZE = { duration: 220, easing: Easing.out(Easing.cubic), reduceMotion: REDUZIR };

// Ícone da aba: dá um pulinho (1 → 1,15 → 1) ao ser tocado.
function IconeAba({ nome, cor, pulo }: { nome: NomeIcone; cor: string; pulo: number }) {
  const escala = useSharedValue(1);
  useEffect(() => {
    if (pulo === 0) return;
    const c = { duration: 100, reduceMotion: REDUZIR };
    escala.value = withSequence(withTiming(1.15, c), withTiming(1, c));
  }, [pulo, escala]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  return (
    <Animated.View style={estilo}>
      <MaterialCommunityIcons name={nome} size={24} color={cor} />
    </Animated.View>
  );
}

export function BarraAbas({ state, descriptors, emitter, navigateToTab, insets, position }: PropsBarra) {
  const t = useTema();
  const [largura, setLargura] = useState(0);
  const [pulos, setPulos] = useState<Record<string, number>>({});
  const larguraAba = largura > 0 ? (largura - RESPIRO * 2) / state.routes.length : 0;
  // A pílula segue a posição do pager: acompanha o dedo no arraste e a troca por toque.
  // Sem posição (ex.: ambiente de teste), desliza por tempo, sem inércia.
  const x = useSharedValue(state.index * larguraAba);
  useEffect(() => {
    x.value = withTiming(state.index * larguraAba, DESLIZE);
  }, [state.index, larguraAba, x]);
  const estiloTempo = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View pointerEvents="box-none" style={[estilos.camada, { bottom: Math.max(insets.bottom, 0) + MARGEM }]}>
      <View
        onLayout={(e) => setLargura(e.nativeEvent.layout.width)}
        style={[estilos.pilula, { backgroundColor: t.fundo, borderColor: t.divisoria, shadowColor: t.sombra }]}
      >
        {larguraAba > 0 && (
          <>
            {position ? (
              <AnimatedRN.View testID="destaque-aba" pointerEvents="none" style={[{ position: "absolute", left: RESPIRO, top: 6, bottom: 6, width: larguraAba, borderRadius: 18, backgroundColor: t.primaria, opacity: 0.12 }, { transform: [{ translateX: AnimatedRN.multiply(position, larguraAba) }] }]} />
            ) : (
              <Animated.View testID="destaque-aba" pointerEvents="none" style={[{ position: "absolute", left: RESPIRO, top: 6, bottom: 6, width: larguraAba, borderRadius: 18, backgroundColor: t.primaria, opacity: 0.12 }, estiloTempo]} />
            )}
          </>
        )}
        {state.routes.map((rota, i) => {
          const ativa = state.index === i;
          const opcoes = descriptors[rota.key]!.options;
          const rotulo = opcoes.title ?? rota.name;
          return (
            <Pressable
              key={rota.key}
              accessibilityRole="button"
              accessibilityLabel={rotulo}
              accessibilityState={{ selected: ativa }}
              hitSlop={6}
              onPress={() => {
                setPulos((p) => ({ ...p, [rota.key]: (p[rota.key] ?? 0) + 1 }));
                const evento = emitter.emit({ type: "tabPress", target: rota.key, canPreventDefault: true });
                if (!ativa && !evento.defaultPrevented) navigateToTab(rota.key);
              }}
              style={estilos.botao}
            >
              <IconeAba nome={ICONES_ABAS[rota.name] ?? "circle-outline"} cor={ativa ? t.primaria : t.texto2} pulo={pulos[rota.key] ?? 0} />
              <Text numberOfLines={1} style={{ fontSize: 11, marginTop: 2, fontWeight: ativa ? "700" : "500", color: ativa ? t.primariaTexto : t.texto2 }}>
                {rotulo}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  camada: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  pilula: {
    flexDirection: "row",
    width: "90%",
    height: ALTURA,
    paddingHorizontal: RESPIRO,
    alignItems: "center",
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  botao: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center" },
});
