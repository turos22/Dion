import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { diaNoFuso } from "@dion/nucleo";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Hoje = components["schemas"]["Hoje"];

export function diaDoPrazo(fuso: string, item: { fim?: string | null }): string | undefined {
  return item.fim ? diaNoFuso(item.fim, fuso) : undefined;
}

export function useHoje() {
  const deps = useDion();
  useRefazerAoMudarRede("hoje");
  return useQuery({
    queryKey: ["hoje"],
    queryFn: () => lerComCache<Hoje>(deps, "hoje", async () => exigir(await deps.cliente.GET("/hoje"))),
  });
}
