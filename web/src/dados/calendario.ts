import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type DiaDoMes = components["schemas"]["DiaDoMes"];
export type DadosMes = { dias: DiaDoMes[]; fuso: string };

const doisDigitos = (n: number) => String(n).padStart(2, "0");

export function useMes(ano: number, mes: number) {
  const deps = useDion();
  useRefazerAoMudarRede("mes");
  return useQuery({
    queryKey: ["mes", ano, mes],
    queryFn: () =>
      lerComCache<DadosMes>(deps, `mes:${ano}-${doisDigitos(mes)}`, async () => {
        const dias = exigir(await deps.cliente.GET("/calendario/mes/{ano}/{mes}", { params: { path: { ano, mes } } }));
        const fuso = await deps.cliente
          .GET("/preferencias")
          .then((r) => exigir(r).fuso)
          .catch(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
        return { dias, fuso };
      }),
  });
}
