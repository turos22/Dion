import * as SecureStore from "expo-secure-store";
import type { ArmazenamentoSessao } from "@dion/api";

const CHAVE = "dion.renovacao";

export const armazenamentoSecureStore: ArmazenamentoSessao = {
  lerRenovacao: () => SecureStore.getItemAsync(CHAVE),
  gravarRenovacao: (t) => SecureStore.setItemAsync(CHAVE, t),
  limpar: () => SecureStore.deleteItemAsync(CHAVE),
};
