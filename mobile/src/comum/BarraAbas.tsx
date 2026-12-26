import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Tabs } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTema } from "../tema";

type PropsBarra = Parameters<NonNullable<ComponentProps<typeof Tabs>["tabBar"]>>[0];
type NomeIcone = ComponentProps<typeof MaterialCommunityIcons>["name"];

export const ICONES_ABAS: Record<string, NomeIcone> = {
  inicio: "home-variant-outline",
  calendario: "calendar-month-outline",
  setores: "view-grid-outline",
  configuracoes: "cog-outline",
};

const ALTURA = 60;
const MARGEM = 12;
// Espaço que o conteúdo das abas deixa livre no rodapé para não ficar atrás da pílula.
export function useEspacoAbas(): number {
  return useSafeAreaInsets().bottom + ALTURA + MARGEM + 16;
}

export function BarraAbas({ state, descriptors, emitter, navigateToTab, insets }: PropsBarra) {
  const t = useTema();
  return (
    <View pointerEvents="box-none" style={[estilos.camada, { bottom: Math.max(insets.bottom, 0) + MARGEM }]}>
      <View style={[estilos.pilula, { backgroundColor: t.fundo, borderColor: t.divisoria }]}>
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
              style={[estilos.botao, ativa && { backgroundColor: t.superficieSuave }]}
            >
              <MaterialCommunityIcons name={ICONES_ABAS[rota.name] ?? "circle-outline"} size={26} color={ativa ? t.primaria : t.texto2} />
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
    height: ALTURA,
    paddingHorizontal: 8,
    gap: 8,
    alignItems: "center",
    borderRadius: ALTURA / 2,
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  botao: { width: 56, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
