import { useQueries, useQuery } from "@tanstack/react-query";
import { ErroApi, exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { corDoSetor, diaNoFuso, indicePorCriacao } from "@dion/nucleo";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Setor = components["schemas"]["Setor"];

export function useSetores() {
  const deps = useDion();
  useRefazerAoMudarRede("setores");
  return useQuery({
    queryKey: ["setores"],
    queryFn: () => lerComCache<Setor[]>(deps, "setores", async () => exigir(await deps.cliente.GET("/setores"))),
  });
}

export type NoArvore = components["schemas"]["NoArvore"];

export function useTodosSetores() {
  const deps = useDion();
  useRefazerAoMudarRede("setores");
  return useQuery({
    queryKey: ["setores", "todos"],
    queryFn: () =>
      lerComCache<Setor[]>(deps, "setores-todos", async () => exigir(await deps.cliente.GET("/setores", { params: { query: { arquivados: true } } }))),
  });
}

export function useArvore(setorId: string) {
  const deps = useDion();
  useRefazerAoMudarRede("arvore");
  return useQuery({
    queryKey: ["arvore", setorId],
    queryFn: () =>
      lerComCache<NoArvore[]>(deps, `arvore:${setorId}`, async () =>
        exigir(await deps.cliente.GET("/setores/{id}/arvore", { params: { path: { id: setorId } } })),
      ),
  });
}

export function useArvoresEmCache(ids: string[]) {
  const { cache } = useDion();
  const resultados = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["arvore-cache", id],
      queryFn: async () => (await cache.ler<NoArvore[]>(`arvore:${id}`))?.valor ?? null,
    })),
  });
  return new Map(ids.map((id, i) => [id, resultados[i]?.data ?? null]));
}

export type Contagem = { abertas: number; atrasadas: number };

export function contarFolhas(nos: NoArvore[], hoje: string, fuso: string): Contagem {
  const c: Contagem = { abertas: 0, atrasadas: 0 };
  const percorrer = (n: NoArvore) => {
    if (n.filhos.length > 0) return n.filhos.forEach(percorrer);
    if (n.tarefa.estado !== "aberta") return;
    c.abertas++;
    const fim = n.tarefa.periodo_efetivo.fim;
    if (fim && diaNoFuso(fim, fuso) < hoje) c.atrasadas++;
  };
  nos.forEach(percorrer);
  return c;
}

export function mensagemErroSetor(e: unknown): string {
  if (e instanceof ErroApi) {
    if (e.codigo === "duplicado") return "Já existe uma área com esse prefixo.";
    if (e.codigo === "validacao") return e.message;
  }
  return "Não foi possível salvar a área. Tente de novo.";
}

export function useAcoesSetor() {
  const { cliente, queryClient } = useDion();
  const atualizar = () =>
    Promise.all(["setores", "arvore", "arvore-cache"].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
  return {
    criar: async (corpo: { nome: string; prefixo: string; cor?: string; descricao?: string }) => {
      exigir(await cliente.POST("/setores", { body: corpo }));
      await atualizar().catch(() => undefined);
    },
    editar: async (id: string, corpo: { nome?: string; descricao?: string | null }) => {
      exigir(await cliente.PATCH("/setores/{id}", { params: { path: { id } }, body: corpo }));
      await atualizar().catch(() => undefined);
    },
    arquivar: async (id: string) => {
      exigir(await cliente.POST("/setores/{id}/arquivar", { params: { path: { id } } }));
      await atualizar().catch(() => undefined);
    },
    desarquivar: async (id: string) => {
      exigir(await cliente.POST("/setores/{id}/desarquivar", { params: { path: { id } } }));
      await atualizar().catch(() => undefined);
    },
  };
}

export function useCorDoSetor() {
  const lista = useTodosSetores().data?.dados;
  return (setorId: string, cor?: string | null): string => {
    const i = indicePorCriacao(lista)(setorId);
    return corDoSetor({ cor: cor ?? lista?.[i]?.cor }, i);
  };
}
