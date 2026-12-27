import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";

export type TokenAcesso = components["schemas"]["TokenAcesso"];

const CHAVE = ["tokens"];

export function useTokens() {
  const { cliente } = useDion();
  return useQuery({ queryKey: CHAVE, retry: false, queryFn: async () => exigir(await cliente.GET("/tokens")) });
}

export function useAcoesTokens() {
  const { cliente, queryClient } = useDion();
  const reconsultar = () => queryClient.invalidateQueries({ queryKey: CHAVE });
  return {
    // Devolve o valor do token, que o servidor só mostra nesta resposta.
    criar: async (nome: string): Promise<string> => {
      const r = exigir(await cliente.POST("/tokens", { body: { nome } }));
      await reconsultar();
      return r.segredo;
    },
    revogar: async (id: string) => {
      exigir(await cliente.DELETE("/tokens/{id}", { params: { path: { id } } }));
      await reconsultar();
    },
  };
}
