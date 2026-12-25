import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Item = components["schemas"]["Item"];

export function useEmAberto() {
  const deps = useDion();
  useRefazerAoMudarRede("em-aberto");
  return useQuery({
    queryKey: ["em-aberto"],
    queryFn: () => lerComCache<Item[]>(deps, "em-aberto", async () => exigir(await deps.cliente.GET("/em-aberto"))),
  });
}
