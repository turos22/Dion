import type { ArmazenamentoSessao } from "@dion/api";
import type { Chamar } from "./desktop";

const S = "main.SessaoServico.";

export function criarArmazenamentoDesktop(chamar: Chamar): ArmazenamentoSessao {
  return {
    async lerRenovacao() {
      return ((await chamar(S + "LerRenovacao")) as string) || null;
    },
    async gravarRenovacao(t) {
      await chamar(S + "GravarRenovacao", t);
    },
    async limpar() {
      await chamar(S + "Limpar");
    },
  };
}
