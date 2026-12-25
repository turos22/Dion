import { useCallback, useEffect, useState } from "react";
import { ErroApi, exigir } from "@dion/api";
import type { ItemFila } from "@dion/offline";
import { useDion } from "../contexto";
import { CHAVES_TAREFAS } from "./chaves";
import type { Item } from "./emAberto";

export { CHAVES_TAREFAS };

export type ResultadoConcluir = { ok: true } | { ok: false; filhosAbertos: number };

function useItensFila() {
  const { fila } = useDion();
  const [itens, setItens] = useState<ItemFila[]>([]);
  useEffect(() => {
    let ativo = true;
    const ler = () => void fila.listar().then((l) => ativo && setItens(l));
    ler();
    const cancelar = fila.aoMudar(ler);
    return () => {
      ativo = false;
      cancelar();
    };
  }, [fila]);
  return itens;
}

export function useCriacoesPendentes() {
  return useItensFila().filter((i) => i.tipo === "criar_tarefa");
}

export function useFilaPendente() {
  const itens = useItensFila();
  return new Set(itens.filter((i) => i.tipo === "marcar_ocorrencia" && i.alvo).map((i) => `${i.alvo!.tarefaId}|${i.alvo!.data}`));
}

export function useAcoesTarefa() {
  const { cliente, fila, rede, queryClient } = useDion();

  const atualizar = useCallback(() => {
    CHAVES_TAREFAS.forEach((k) => void queryClient.invalidateQueries({ queryKey: [k] }));
  }, [queryClient]);

  const concluir = useCallback(
    async (id: string, confirmar = false): Promise<ResultadoConcluir> => {
      try {
        exigir(
          await cliente.POST("/tarefas/{id}/concluir", {
            params: { path: { id }, query: confirmar ? { confirmar: true } : {} },
          }),
        );
        atualizar();
        return { ok: true };
      } catch (e) {
        if (e instanceof ErroApi && e.codigo === "filhos_abertos") {
          const q = (e.detalhes as { quantidade?: number } | undefined)?.quantidade;
          return { ok: false, filhosAbertos: q ?? 0 };
        }
        throw e;
      }
    },
    [cliente, atualizar],
  );

  const marcarOcorrencia = useCallback(
    async (tarefaId: string, data: string) => {
      const corpo = { estado: "feita" as const };
      if (rede.online()) {
        try {
          exigir(await cliente.PUT("/tarefas/{id}/ocorrencias/{data}", { params: { path: { id: tarefaId, data } }, body: corpo }));
          atualizar();
          return;
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
        }
      }
      await fila.adicionar("marcar_ocorrencia", corpo, { tarefaId, data });
    },
    [cliente, fila, rede, atualizar],
  );

  return { concluir, marcarOcorrencia };
}

export function useConclusao() {
  const { concluir, marcarOcorrencia } = useAcoesTarefa();
  const [pedido, setPedido] = useState<{ item: Item; quantidade: number } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const mensagem = "Não foi possível concluir. Tente de novo.";

  const marcar = async (item: Item, dataOcorrencia: string, atrasada = false) => {
    setFalha(null);
    try {
      if (!atrasada && item.ocorrencia != null) await marcarOcorrencia(item.tarefa_id, dataOcorrencia);
      else {
        const r = await concluir(item.tarefa_id);
        if (!r.ok) setPedido({ item, quantidade: r.filhosAbertos });
      }
    } catch {
      setFalha(mensagem);
    }
  };

  const confirmar = async () => {
    const p = pedido;
    setPedido(null);
    if (!p) return;
    try {
      await concluir(p.item.tarefa_id, true);
    } catch {
      setFalha(mensagem);
    }
  };

  return { marcar, pedido, confirmar, cancelar: () => setPedido(null), falha };
}
