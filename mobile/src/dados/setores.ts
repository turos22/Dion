import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { corDoSetor, indicePorCriacao } from "@dion/nucleo";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Setor = components["schemas"]["Setor"];

export function useTodosSetores() {
  const deps = useDion();
  useRefazerAoMudarRede("setores");
  return useQuery({
    queryKey: ["setores", "todos"],
    queryFn: () =>
      lerComCache<Setor[]>(deps, "setores-todos", async () => exigir(await deps.cliente.GET("/setores", { params: { query: { arquivados: true } } }))),
  });
}

export function useCorDoSetor() {
  const lista = useTodosSetores().data?.dados;
  return (setorId: string, cor?: string | null): string => {
    const i = indicePorCriacao(lista)(setorId);
    return corDoSetor({ cor: cor ?? lista?.[i]?.cor }, i);
  };
}
