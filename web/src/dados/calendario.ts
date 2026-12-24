import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type DiaDoMes = components["schemas"]["DiaDoMes"];

const doisDigitos = (n: number) => String(n).padStart(2, "0");

export function useMes(periodo: { ano: number; mes: number } | null) {
  const deps = useDion();
  useRefazerAoMudarRede("mes");
  return useQuery({
    queryKey: ["mes", periodo?.ano, periodo?.mes],
    enabled: periodo !== null,
    placeholderData: keepPreviousData,
    queryFn: () => {
      const { ano, mes } = periodo!;
      return lerComCache<DiaDoMes[]>(deps, `mes:${ano}-${doisDigitos(mes)}`, async () =>
        exigir(await deps.cliente.GET("/calendario/mes/{ano}/{mes}", { params: { path: { ano, mes } } })),
      );
    },
  });
}
