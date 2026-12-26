import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Tabs } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTema } from "../tema";

type PropsBarra = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];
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

export function BarraAbas({ state, descriptors, emitter, navigateToTab, insets }: PropsBarra) {
  const t = useTema();
  return (
    <View pointerEvents="box-none" style={[estilos.camada, { bottom: Math.max(insets.bottom, 0) + MARGEM }]}>
      <View style={[estilos.pilula, { backgroundColor: t.fundo, borderColor: t.divisoria, shadowColor: t.sombra }]}>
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
                const evento = emitter.emit({ type: "tabPress", target: rota.key, canPreventDefault: true });
                if (!ativa && !evento.defaultPrevented) navigateToTab(rota.key);
              }}
              style={estilos.botao}
            >
              <MaterialCommunityIcons name={ICONES_ABAS[rota.name] ?? "circle-outline"} size={24} color={ativa ? t.primaria : t.texto2} />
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
    paddingHorizontal: 6,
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
