import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { hojeNoFuso } from "@dion/nucleo";
import { useDion } from "../contexto";
import { lerComCache, type Leitura } from "./leitura";

export type Recomendacao = components["schemas"]["Recomendacao"];
// Guardado no cache "recomendacoes": o resumo da manhã só usa as do mesmo dia.
export type RecomendacoesDoDia = { data: string; itens: Recomendacao[] };

const CHAVE = ["recomendacoes"];

export function useRecomendacoes(fuso: string | undefined) {
  const deps = useDion();
  return useQuery({
    queryKey: CHAVE,
    enabled: !!fuso,
    retry: false,
    queryFn: () =>
      lerComCache<RecomendacoesDoDia>(deps, "recomendacoes", async () => ({
        data: hojeNoFuso(fuso!, new Date()),
        itens: exigir(await deps.cliente.GET("/recomendacoes/hoje")),
      })),
  });
}

export function useDispensarRecomendacao() {
  const { cliente, queryClient } = useDion();
  return async (id: string) => {
    queryClient.setQueryData<Leitura<RecomendacoesDoDia>>(CHAVE, (l) =>
      l ? { ...l, dados: { ...l.dados, itens: l.dados.itens.filter((r) => r.id !== id) } } : l,
    );
    try {
      exigir(await cliente.POST("/recomendacoes/{id}/dispensar", { params: { path: { id } } }));
    } finally {
      await queryClient.invalidateQueries({ queryKey: CHAVE });
    }
  };
}
