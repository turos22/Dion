import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Setor = components["schemas"]["Setor"];

export function useSetores() {
  const deps = useDion();
  useRefazerAoMudarRede("setores");
  return useQuery({
    queryKey: ["setores"],
    queryFn: () => lerComCache<Setor[]>(deps, "setores", async () => exigir(await deps.cliente.GET("/setores"))),
  });
}
