import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { diaNoFuso } from "../datas";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Hoje = components["schemas"]["Hoje"];

export type DadosHoje = Hoje & {
  fuso: string;
  prazos: Record<string, string>;
};

// O Item não traz a data do prazo; busca o fim efetivo de cada atrasada para contar os dias.
export function diaDoPrazo(dados: DadosHoje, tarefaId: string): string | undefined {
  const fim = dados.prazos[tarefaId];
  return fim ? diaNoFuso(fim, dados.fuso) : undefined;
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
        const prazos: Record<string, string> = {};
        await Promise.all(
          hoje.atrasadas.map(async (i) => {
            try {
              const t = exigir(await cliente.GET("/tarefas/{id}", { params: { path: { id: i.tarefa_id } } }));
              const fim = t.periodo_efetivo.fim ?? t.fim;
              if (fim) prazos[i.tarefa_id] = fim;
            } catch {
              // sem prazo: a linha mostra só "atrasada"
            }
          }),
        );
        return { ...hoje, fuso, prazos };
      }),
  });
}
