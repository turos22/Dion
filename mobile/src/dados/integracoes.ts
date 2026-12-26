import { useQuery } from "@tanstack/react-query";
import * as WebBrowser from "expo-web-browser";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";

export type SituacaoGoogle = components["schemas"]["SituacaoGoogle"];

export const VOLTA_GOOGLE = "dion://integracoes";
const CHAVE = ["integracoes", "google"];

export function useSituacaoGoogle() {
  const { cliente } = useDion();
  return useQuery({
    queryKey: CHAVE,
    queryFn: async () => exigir(await cliente.GET("/integracoes/google")),
    retry: false,
  });
}

export function useAcoesGoogle() {
  const { cliente, queryClient } = useDion();
  const reconsultar = () => queryClient.invalidateQueries({ queryKey: CHAVE });
  return {
    // Devolve o valor de ?google= do retorno, ou null se o usuário fechou o navegador.
    conectar: async (): Promise<string | null> => {
      const { url } = exigir(await cliente.POST("/integracoes/google/conectar", { body: { volta: VOLTA_GOOGLE } }));
      try {
        const r = await WebBrowser.openAuthSessionAsync(url, VOLTA_GOOGLE);
        if (r.type !== "success") return null;
        return /[?&]google=([^&#]+)/.exec(r.url)?.[1] ?? null;
      } finally {
        await reconsultar();
      }
    },
    reconsultar,
    desconectar: async () => {
      exigir(await cliente.DELETE("/integracoes/google"));
      await reconsultar();
    },
  };
}
