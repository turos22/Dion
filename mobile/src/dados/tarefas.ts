import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErroApi, exigir, type components } from "@dion/api";
import type { ItemFila } from "@dion/offline";
import { diaMes, textoDoCodigo } from "@dion/nucleo";
import { useDion } from "../contexto";
import { gerarId } from "../adaptadores/id";
import { CHAVES_TAREFAS } from "./chaves";
import type { Item } from "./emAberto";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Tarefa = components["schemas"]["Tarefa"];
export type EntradaTarefa = components["schemas"]["EntradaTarefa"];
export type EdicaoTarefa = components["schemas"]["EdicaoTarefa"];
export type Ajuste = components["schemas"]["Ajuste"];
export type Periodo = components["schemas"]["Periodo"];
export type Categoria = components["schemas"]["Categoria"];
export type Origem = components["schemas"]["Origem"];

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

  // `antes`: promessa esperada entre a resposta da API e a atualização das listas
  // (a UI segura a linha um pouco para o ✓ ser visto). Não atrasa a chamada em si.
  const concluir = useCallback(
    async (id: string, confirmar = false, antes?: Promise<unknown>): Promise<ResultadoConcluir> => {
      try {
        exigir(
          await cliente.POST("/tarefas/{id}/concluir", {
            params: { path: { id }, query: confirmar ? { confirmar: true } : {} },
          }),
        );
        if (antes) await antes;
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
    async (tarefaId: string, data: string, antes?: Promise<unknown>) => {
      const corpo = { estado: "feita" as const };
      if (rede.online()) {
        try {
          exigir(await cliente.PUT("/tarefas/{id}/ocorrencias/{data}", { params: { path: { id: tarefaId, data } }, body: corpo }));
          if (antes) await antes;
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

export type Marcacao = { item: Item; data: string; atrasada: boolean };

// Conclusão em duas etapas visuais: o círculo enche e o ✓ aparece (~250 ms), segura
// (~350 ms) e só então as listas atualizam e a linha sai com a animação de saída.
export const SEGURAR_CHECK = 600;

function esperar(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function useConclusao() {
  const { concluir, marcarOcorrencia } = useAcoesTarefa();
  const [aConfirmar, setAConfirmar] = useState<Marcacao | null>(null);
  const [pedido, setPedido] = useState<{ item: Item; quantidade: number } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const [emConclusao, setEmConclusao] = useState<ReadonlySet<string>>(new Set());
  const mensagem = "Não foi possível concluir. Tente de novo.";

  const iniciar = (id: string) => setEmConclusao((s) => new Set(s).add(id));
  const terminar = (id: string) =>
    setEmConclusao((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });

  // Marca na UI na hora, chama a API sem atraso e segura a atualização até o ✓ ser visto.
  const comCheck = async (id: string, acao: (antes: Promise<void>) => Promise<boolean>) => {
    iniciar(id);
    const antes = esperar(SEGURAR_CHECK);
    try {
      if (!(await acao(antes))) return;
      await antes;
    } catch {
      setFalha(mensagem);
    } finally {
      terminar(id);
    }
  };

  const marcar = (item: Item, data: string, atrasada = false) => {
    setFalha(null);
    setAConfirmar({ item, data, atrasada });
  };

  const confirmarMarcacao = async () => {
    const m = aConfirmar;
    setAConfirmar(null);
    if (!m) return;
    await comCheck(m.item.tarefa_id, async (antes) => {
      if (!m.atrasada && m.item.ocorrencia != null) {
        await marcarOcorrencia(m.item.tarefa_id, m.data, antes);
        return true;
      }
      const r = await concluir(m.item.tarefa_id, false, antes);
      if (!r.ok) setPedido({ item: m.item, quantidade: r.filhosAbertos });
      return r.ok;
    });
  };

  const confirmar = async () => {
    const p = pedido;
    setPedido(null);
    if (!p) return;
    await comCheck(p.item.tarefa_id, async (antes) => {
      await concluir(p.item.tarefa_id, true, antes);
      return true;
    });
  };

  return {
    marcar, aConfirmar, confirmarMarcacao, cancelarMarcacao: () => setAConfirmar(null),
    pedido, confirmar, cancelar: () => setPedido(null), falha,
    concluindo: (id: string) => emConclusao.has(id),
  };
}

export function useTarefa(id: string | undefined) {
  const deps = useDion();
  useRefazerAoMudarRede("tarefa");
  return useQuery({
    queryKey: ["tarefa", id],
    enabled: !!id,
    queryFn: () =>
      lerComCache<Tarefa>(deps, `tarefa:${id}`, async () => exigir(await deps.cliente.GET("/tarefas/{id}", { params: { path: { id: id! } } }))),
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
  return {
    criar: async (corpo: EntradaTarefa): Promise<Tarefa | null> => {
      await cache.gravar("ultimo-setor", corpo.setor_id).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: ["ultimo-setor"] });
      const chave = gerarId();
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
  const afetadas = (e.detalhes as { afetadas?: Ajuste[] } | undefined)?.afetadas ?? [];
  return afetadas.map((a) => `${a.nome}: ${periodoCurto(a.atual, fuso, "–")} → ${periodoCurto(a.ajustado, fuso, "–")}`);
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
  if (e instanceof TypeError) return "Sem conexão com o servidor. Tente de novo.";
  return "Não foi possível salvar a tarefa. Tente de novo.";
}
