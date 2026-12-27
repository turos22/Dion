import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErroApi, exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache, useRefazerAoMudarRede, type Leitura } from "./leitura";

export type Rotina = components["schemas"]["Rotina"];
export type EntradaRotina = components["schemas"]["EntradaRotina"];
export type EdicaoRotina = components["schemas"]["EdicaoRotina"];

export const CHAVE_ROTINAS = "rotinas";

export function alternarNaLista(lista: Rotina[], id: string): Rotina[] {
  return lista.map((r) => {
    if (r.id !== id) return r;
    const feita = !r.feita_hoje;
    const passo = r.prevista_hoje ? (feita ? 1 : -1) : 0;
    return { ...r, feita_hoje: feita, sequencia: Math.max(0, r.sequencia + passo) };
  });
}

export function separarPorHoje(lista: Rotina[]): { hoje: Rotina[]; outros: Rotina[] } {
  const ativas = lista.filter((r) => r.ativa);
  return {
    hoje: ativas.filter((r) => r.prevista_hoje),
    outros: [...ativas.filter((r) => !r.prevista_hoje), ...lista.filter((r) => !r.ativa)],
  };
}

// Marcar esta rotina fecha o dia? (era a última prevista para hoje ainda por fazer)
export function completaODia(lista: Rotina[], rotina: Rotina): boolean {
  const { hoje } = separarPorHoje(lista);
  if (rotina.feita_hoje || !hoje.some((r) => r.id === rotina.id)) return false;
  return hoje.every((r) => r.id === rotina.id || r.feita_hoje);
}

export function useRotinas() {
  const deps = useDion();
  useRefazerAoMudarRede(CHAVE_ROTINAS);
  return useQuery({
    queryKey: [CHAVE_ROTINAS],
    queryFn: () => lerComCache<Rotina[]>(deps, CHAVE_ROTINAS, async () => exigir(await deps.cliente.GET("/rotinas"))),
  });
}

export function mensagemErroRotina(e: unknown): string {
  if (e instanceof ErroApi && e.codigo === "validacao") return e.message;
  return "Não foi possível salvar a rotina. Tente de novo.";
}

export function useAcoesRotina() {
  const { cliente, queryClient, cache, fila, rede } = useDion();
  const atualizar = useCallback(() => queryClient.invalidateQueries({ queryKey: [CHAVE_ROTINAS] }).catch(() => undefined), [queryClient]);

  const alternar = useCallback(
    async (rotina: Rotina, hoje: string) => {
      const marcar = !rotina.feita_hoje;
      const anterior = queryClient.getQueryData<Leitura<Rotina[]>>([CHAVE_ROTINAS]);
      if (anterior) {
        const nova = { ...anterior, dados: alternarNaLista(anterior.dados, rotina.id) };
        queryClient.setQueryData([CHAVE_ROTINAS], nova);
        await cache.gravar(CHAVE_ROTINAS, nova.dados).catch(() => undefined);
      }
      const params = { params: { path: { id: rotina.id, data: hoje } } };
      if (rede.online()) {
        try {
          exigir(marcar ? await cliente.PUT("/rotinas/{id}/marcas/{data}", params) : await cliente.DELETE("/rotinas/{id}/marcas/{data}", params));
          await atualizar();
          return;
        } catch (e) {
          if (!(e instanceof TypeError)) {
            if (anterior) queryClient.setQueryData([CHAVE_ROTINAS], anterior);
            throw e;
          }
        }
      }
      await fila.adicionar(marcar ? "marcar_rotina" : "desmarcar_rotina", { nome: rotina.nome }, { rotinaId: rotina.id, data: hoje });
    },
    [cliente, queryClient, cache, fila, rede, atualizar],
  );

  return {
    alternar,
    criar: async (corpo: EntradaRotina) => {
      const r = exigir(await cliente.POST("/rotinas", { body: corpo }));
      await atualizar();
      return r;
    },
    editar: async (id: string, corpo: EdicaoRotina) => {
      const r = exigir(await cliente.PATCH("/rotinas/{id}", { params: { path: { id } }, body: corpo }));
      await atualizar();
      return r;
    },
    excluir: async (id: string) => {
      exigir(await cliente.DELETE("/rotinas/{id}", { params: { path: { id } } }));
      await atualizar();
    },
  };
}
