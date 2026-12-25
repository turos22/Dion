import { useColorScheme } from "react-native";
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

export function useTema(): Tokens {
  return useColorScheme() === "dark" ? ESCURO : CLARO;
}
