import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Item } from "./emAberto";
import { ErroApi, exigir, type components } from "@dion/api";
import type { ItemFila } from "@dion/offline";
import { useDion } from "../contexto";
import { diaMes } from "../datas";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Tarefa = components["schemas"]["Tarefa"];
export type EntradaTarefa = components["schemas"]["EntradaTarefa"];
export type EdicaoTarefa = components["schemas"]["EdicaoTarefa"];
export type Ajuste = components["schemas"]["Ajuste"];
export type Periodo = components["schemas"]["Periodo"];
export type Categoria = components["schemas"]["Categoria"];
export type Origem = components["schemas"]["Origem"];

export const CHAVES_TAREFAS = ["hoje", "em-aberto", "mes", "setores", "arvore", "arvore-cache", "tarefa"];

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

export function useTarefa(id: string) {
  const deps = useDion();
  useRefazerAoMudarRede("tarefa");
  return useQuery({
    queryKey: ["tarefa", id],
    queryFn: () =>
      lerComCache<Tarefa>(deps, `tarefa:${id}`, async () => exigir(await deps.cliente.GET("/tarefas/{id}", { params: { path: { id } } }))),
  });
}

export function useCategorias() {
  const deps = useDion();
  return useQuery({
    queryKey: ["categorias"],
    queryFn: () => lerComCache<Categoria[]>(deps, "categorias", async () => exigir(await deps.cliente.GET("/categorias"))),
  });
}

export function useOrigens() {
  const deps = useDion();
  return useQuery({
    queryKey: ["origens"],
    queryFn: () => lerComCache<Origem[]>(deps, "origens", async () => exigir(await deps.cliente.GET("/origens"))),
  });
}

export function useUltimoSetor() {
  const { cache } = useDion();
  return useQuery({ queryKey: ["ultimo-setor"], queryFn: async () => (await cache.ler<string>("ultimo-setor"))?.valor ?? null });
}

export function useEdicaoTarefa() {
  const { cliente, cache, fila, rede, queryClient } = useDion();
  const atualizar = () => Promise.all(CHAVES_TAREFAS.map((k) => queryClient.invalidateQueries({ queryKey: [k] }))).catch(() => undefined);
  const caminho = (id: string) => ({ params: { path: { id } } });
  const gravarUltimo = async (setorId?: string) => {
    if (!setorId) return;
    await cache.gravar("ultimo-setor", setorId).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: ["ultimo-setor"] });
  };
  return {
    criar: async (corpo: EntradaTarefa): Promise<Tarefa | null> => {
      await gravarUltimo(corpo.setor_id);
      const chave = crypto.randomUUID();
      if (rede.online()) {
        try {
          const t = exigir(await cliente.POST("/tarefas", { params: { header: { "Idempotency-Key": chave } }, body: corpo }));
          await atualizar();
          return t;
        } catch (e) {
          if (!(e instanceof TypeError) || corpo.pai_id) throw e;
        }
      }
      await fila.adicionar("criar_tarefa", corpo, undefined, chave);
      return null;
    },
    editar: async (id: string, corpo: EdicaoTarefa, confirmar = false) => {
      const t = exigir(await cliente.PATCH("/tarefas/{id}", { params: { path: { id }, query: confirmar ? { confirmar: true } : {} }, body: corpo }));
      await atualizar();
      return t;
    },
    mover: async (id: string, destino: components["schemas"]["EntradaMover"]) => {
      exigir(await cliente.POST("/tarefas/{id}/mover", { ...caminho(id), body: destino }));
      await atualizar();
    },
    cancelar: async (id: string) => {
      exigir(await cliente.POST("/tarefas/{id}/cancelar", caminho(id)));
      await atualizar();
    },
    reabrir: async (id: string) => {
      exigir(await cliente.POST("/tarefas/{id}/reabrir", caminho(id)));
      await atualizar();
    },
    excluir: async (id: string) => {
      exigir(await cliente.DELETE("/tarefas/{id}", caminho(id)));
      queryClient.removeQueries({ queryKey: ["tarefa", id] });
      await atualizar();
    },
  };
}

function periodoCurto(p: Periodo | undefined, fuso: string, sep: string): string {
  const f = (iso?: string | null) => (iso ? diaMes(iso, fuso) : "…");
  return `${f(p?.inicio)}${sep}${f(p?.fim)}`;
}

export function afetadasDoConflito(e: unknown, fuso: string): string[] | null {
  if (!(e instanceof ErroApi) || e.codigo !== "conflito_periodo") return null;
  const afetadas = ((e.detalhes as { afetadas?: Ajuste[] } | undefined)?.afetadas ?? []);
  return afetadas.map((a) => `${a.codigo} · ${a.nome}: ${periodoCurto(a.atual, fuso, "–")} → ${periodoCurto(a.ajustado, fuso, "–")}`);
}

export function textoDoCodigo(codigo: string, mensagem = ""): string | null {
  if (codigo === "ciclo") return "Não dá para mover uma tarefa para dentro dela mesma.";
  if (codigo === "setor_arquivado") return "Este setor está arquivado.";
  if (codigo === "validacao" && mensagem) return mensagem;
  return null;
}

export function mensagemErroTarefa(e: unknown, fuso: string): string {
  if (e instanceof ErroApi) {
    if (e.codigo === "fora_do_periodo") {
      const limite = (e.detalhes as { limite?: Periodo } | undefined)?.limite;
      return `Fora do período do pai (${periodoCurto(limite, fuso, " – ")})`;
    }
    const texto = textoDoCodigo(e.codigo, e.message);
    if (texto) return texto;
  }
  return "Não foi possível salvar a tarefa. Tente de novo.";
}
