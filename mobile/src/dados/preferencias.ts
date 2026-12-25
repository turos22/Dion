import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Preferencias = components["schemas"]["Preferencias"];

export function usePreferencias() {
  const deps = useDion();
  useRefazerAoMudarRede("preferencias");
  return useQuery({
    queryKey: ["preferencias"],
    queryFn: () => lerComCache<Preferencias>(deps, "preferencias", async () => exigir(await deps.cliente.GET("/preferencias"))),
  });
}
