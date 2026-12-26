import { useMemo, useSyncExternalStore } from "react";
import { MD3DarkTheme, MD3LightTheme, type MD3Theme } from "react-native-paper";
import { Appearance, useColorScheme } from "react-native";
import { PALETA } from "@dion/nucleo";

// Tokens do visual Android (spec 2026-12-26-dion-visual-mobile-design): único lugar no mobile.
// `fundo` é a superfície dos cartões; `fundo2` é o fundo da tela.
// `primaria` é o azul de destaque (preenchimentos e ícones, contraste ≥3:1);
// `primariaTexto` é a variante para texto e para botões com rótulo (AA ≥4,5:1).
export const CLARO = {
  primaria: "#1E8CFA",
  primariaTexto: "#0A66C8",
  sobrePrimaria: "#FFFFFF",
  atrasada: "#DC2626",
  fundoAtrasada: "#FFF5F5",
  bordaAtrasada: "#FECACA",
  texto: "#0F172A",
  texto2: "#5F6F86",
  divisoria: "#E6EAF0",
  fundo: "#FFFFFF",
  fundo2: "#F1F4F8",
  superficieSuave: "#EAF3FE",
  textoTopo: "#FFFFFF",
  textoTopo2: "#C9D7FF",
  contagemAtrasada: "#FEE2E2",
  sombra: "#0F172A",
} as const;

export type Tokens = { [K in keyof typeof CLARO]: string };

export const ESCURO: Tokens = {
  primaria: "#3B9BFF",
  primariaTexto: "#3B9BFF",
  sobrePrimaria: "#0B1220",
  atrasada: "#F87171",
  fundoAtrasada: "#2A1416",
  bordaAtrasada: "#5B2328",
  texto: "#E2E8F0",
  texto2: "#94A3B8",
  divisoria: "#263244",
  fundo: "#1A2332",
  fundo2: "#0B1220",
  superficieSuave: "#22324A",
  textoTopo: "#FFFFFF",
  textoTopo2: "#C9D7FF",
  contagemAtrasada: "#4C1D1D",
  sombra: "#000000",
};

export const RAIO = 16;

// Sombra leve dos cartões no claro; no escuro o contraste de superfície basta.
export function sombraCartao(t: Tokens) {
  return t === ESCURO
    ? {}
    : { shadowColor: t.sombra, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 };
}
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
      primary: t.primariaTexto,
      onPrimary: t.sobrePrimaria,
      primaryContainer: t.superficieSuave,
      onPrimaryContainer: t.primariaTexto,
      secondaryContainer: t.superficieSuave,
      onSecondaryContainer: t.primariaTexto,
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
