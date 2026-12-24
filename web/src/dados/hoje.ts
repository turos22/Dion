import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { diaNoFuso } from "../datas";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Hoje = components["schemas"]["Hoje"];

export type DadosHoje = Hoje & { fuso: string };

export function diaDoPrazo(dados: DadosHoje, item: { fim?: string | null }): string | undefined {
  return item.fim ? diaNoFuso(item.fim, dados.fuso) : undefined;
}

export function useHoje() {
  const deps = useDion();
  const { cliente } = deps;
  useRefazerAoMudarRede("hoje");
  return useQuery({
    queryKey: ["hoje"],
    queryFn: () =>
      lerComCache<DadosHoje>(deps, "hoje", async () => {
        const hoje = exigir(await cliente.GET("/hoje"));
        const fuso = await cliente
          .GET("/preferencias")
          .then((r) => exigir(r).fuso)
          .catch(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        return { ...hoje, fuso };
      }),
  });
}
