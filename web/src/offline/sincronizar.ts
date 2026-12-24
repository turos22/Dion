import type { QueryClient } from "@tanstack/react-query";
import type { Fila, ItemFila, Rede, ResultadoEnvio } from "@dion/offline";
import { mapearErro, mapearResposta } from "@dion/offline";
import type { Cliente } from "../contexto";
import { CHAVES_TAREFAS } from "../dados/tarefas";

export const INTERVALO_SINCRONIZACAO_MS = 60_000;

export function criarEnviar(cliente: Cliente) {
  return async (item: ItemFila): Promise<ResultadoEnvio> => {
    try {
      const header = { "Idempotency-Key": item.chave };
      const r =
        item.tipo === "criar_tarefa"
          ? await cliente.POST("/tarefas", { params: { header }, body: item.corpo as never })
          : await cliente.PUT("/tarefas/{id}/ocorrencias/{data}", {
              params: { header, path: { id: item.alvo!.tarefaId, data: item.alvo!.data } },
              body: item.corpo as never,
            });
      return mapearResposta(r.response.status, r.error);
    } catch (e) {
      return mapearErro(e);
    }
  };
}

type Dependencias = {
  fila: Pick<Fila, "esvaziar" | "listar">;
  rede: Pick<Rede, "online" | "aoMudar">;
  queryClient: Pick<QueryClient, "invalidateQueries">;
  intervaloMs?: number;
};

export function iniciarSincronizacao({ fila, rede, queryClient, intervaloMs = INTERVALO_SINCRONIZACAO_MS }: Dependencias): () => void {
  let ativo = true;
  let relogio: ReturnType<typeof setInterval> | null = null;

  const invalidar = (extras: string[] = []) => Promise.all([...CHAVES_TAREFAS, ...extras].map((k) => queryClient.invalidateQueries({ queryKey: [k] }))).catch(() => undefined);

  const sincronizar = async (aposReconexao: boolean) => {
    if (!ativo || !rede.online()) return;
    const resumo = await fila.esvaziar().catch(() => null);
    if (!ativo) return;
    if (aposReconexao) await invalidar(["preferencias"]);
    else if (resumo && resumo.enviados > 0) await invalidar();
  };

  const armar = () => {
    if (relogio) return;
    relogio = setInterval(() => {
      void fila.listar().then((itens) => {
        if (itens.some((i) => !i.erro)) void sincronizar(false);
      });
    }, intervaloMs);
  };
  const desarmar = () => {
    if (relogio) clearInterval(relogio);
    relogio = null;
  };

  const cancelarRede = rede.aoMudar((online) => {
    if (online) {
      armar();
      void sincronizar(true);
    } else desarmar();
  });
  if (rede.online()) {
    armar();
    void sincronizar(false);
  }

  return () => {
    ativo = false;
    desarmar();
    cancelarRede();
  };
}
