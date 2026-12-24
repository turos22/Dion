import { openDB } from "idb";
import type { ArmazenamentoSessao } from "@dion/api";

const CHAVE = "renovacao";

export function criarArmazenamentoWeb(nomeBanco = "dion-sessao"): ArmazenamentoSessao {
  const banco = () =>
    openDB(nomeBanco, 1, {
      upgrade(db) {
        db.createObjectStore("sessao");
      },
    });
  return {
    async lerRenovacao() {
      const db = await banco();
      try {
        return ((await db.get("sessao", CHAVE)) as string | undefined) ?? null;
      } finally {
        db.close();
      }
    },
    async gravarRenovacao(t) {
      const db = await banco();
      try {
        await db.put("sessao", t, CHAVE);
      } finally {
        db.close();
      }
    },
    async limpar() {
      const db = await banco();
      try {
        await db.delete("sessao", CHAVE);
      } finally {
        db.close();
      }
    },
  };
}

export const armazenamentoWeb: ArmazenamentoSessao = criarArmazenamentoWeb();
