import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion, type Externo } from "../contexto";

export type SituacaoGoogle = components["schemas"]["SituacaoGoogle"];

const CHAVE = ["integracoes", "google"];

export function useSituacaoGoogle() {
  const { cliente } = useDion();
  const q = useQuery({
    queryKey: CHAVE,
    queryFn: async () => exigir(await cliente.GET("/integracoes/google")),
    retry: false,
  });
  const { refetch } = q;
  useEffect(() => {
    const aoFocar = () => void refetch();
    window.addEventListener("focus", aoFocar);
    return () => window.removeEventListener("focus", aoFocar);
  }, [refetch]);
  return q;
}

export function useAcoesGoogle() {
  const { cliente, queryClient, externo } = useDion();
  const ext: Externo = externo ?? { volta: `${window.location.origin}/configuracoes`, abrir: (url) => window.location.assign(url) };
  return {
    conectar: async () => {
      const { url } = exigir(await cliente.POST("/integracoes/google/conectar", { body: { volta: ext.volta } }));
      await ext.abrir(url);
    },
    desconectar: async () => {
      exigir(await cliente.DELETE("/integracoes/google"));
      await queryClient.invalidateQueries({ queryKey: CHAVE });
    },
  };
}
