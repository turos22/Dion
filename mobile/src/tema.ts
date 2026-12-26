import { useMemo, useSyncExternalStore } from "react";
import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from "react-native-paper";
import { Appearance, useColorScheme } from "react-native";
import { PALETA } from "@dion/nucleo";

// Mesmos tokens Bússola de web/src/tema/tokens.css; único lugar no mobile.
export const CLARO = {
  primaria: "#1F4FE0",
  atrasada: "#DC2626",
  fundoAtrasada: "#FFF5F5",
  bordaAtrasada: "#FECACA",
  texto: "#0F172A",
  texto2: "#64748B",
  divisoria: "#EEF0F4",
  fundo: "#FFFFFF",
  fundo2: "#F8FAFC",
  superficieSuave: "#F1F5F9",
  textoTopo: "#FFFFFF",
  textoTopo2: "#C9D7FF",
  contagemAtrasada: "#FEE2E2",
} as const;

export type Tokens = { [K in keyof typeof CLARO]: string };

export const ESCURO: Tokens = {
  primaria: "#5B7FF5",
  atrasada: "#F87171",
  fundoAtrasada: "#2A1416",
  bordaAtrasada: "#5B2328",
  texto: "#E2E8F0",
  texto2: "#94A3B8",
  divisoria: "#1E293B",
  fundo: "#0B1120",
  fundo2: "#0F172A",
  superficieSuave: "#1E293B",
  textoTopo: "#FFFFFF",
  textoTopo2: "#C9D7FF",
  contagemAtrasada: "#4C1D1D",
};

export const RAIO = 10;
export { PALETA };

export type Tema = "sistema" | "claro" | "escuro";

let temaAtual: Tema = "sistema";
const ouvintes = new Set<() => void>();
const NATIVO = { sistema: "unspecified", claro: "light", escuro: "dark" } as const;

export function aplicarTema(tema: Tema) {
  if (tema === temaAtual) return;
  temaAtual = tema;
  try {
    Appearance.setColorScheme(NATIVO[tema]);
  } catch {
    // Sem módulo nativo (testes): o override abaixo já basta.
  }
  ouvintes.forEach((f) => f());
}

export function useTemaEscolhido(): Tema {
  return useSyncExternalStore(
    (f) => (ouvintes.add(f), () => void ouvintes.delete(f)),
    () => temaAtual,
  );
}

export function useTema(): Tokens {
  const escolhido = useTemaEscolhido();
  const sistema = useColorScheme();
  if (escolhido === "claro") return CLARO;
  if (escolhido === "escuro") return ESCURO;
  return sistema === "dark" ? ESCURO : CLARO;
}

export function temaPaper(t: Tokens): MD3Theme {
  const base = t === ESCURO ? MD3DarkTheme : MD3LightTheme;
  return {
    ...base,
    roundness: RAIO / 4,
    colors: {
      ...base.colors,
      primary: t.primaria,
      onPrimary: t.textoTopo,
      primaryContainer: t.superficieSuave,
      onPrimaryContainer: t.primaria,
      secondaryContainer: t.superficieSuave,
      onSecondaryContainer: t.primaria,
      background: t.fundo2,
      onBackground: t.texto,
      surface: t.fundo,
      onSurface: t.texto,
      surfaceVariant: t.superficieSuave,
      onSurfaceVariant: t.texto2,
      outline: t.texto2,
      outlineVariant: t.divisoria,
      error: t.atrasada,
      errorContainer: t.contagemAtrasada,
    },
  };
}

export function useTemaPaper(): MD3Theme {
  const t = useTema();
  return useMemo(() => temaPaper(t), [t]);
}
