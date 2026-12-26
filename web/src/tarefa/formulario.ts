import { localNoFuso, type EntradaMeta, type Formulario, type Janela, type Regra } from "@dion/nucleo";
import type { Tarefa } from "../dados/tarefas";

export { diferenca } from "@dion/nucleo";
export type { EntradaMeta, Formulario, Janela, Regra };

export function limparRegra(r: Regra | null | undefined): Regra | null {
  if (!r) return null;
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined && v !== "")) as Regra;
}

export function deTarefa(t: Tarefa, fuso: string): Formulario {
  const hora = (iso?: string | null) => (iso ? localNoFuso(iso, fuso) : "");
  return {
    nome: t.nome, descricao: t.descricao, prioridade: t.prioridade, origem_id: t.origem_id ?? "", categoria_ids: [...t.categoria_ids],
    lembrete: t.lembrete_minutos_antes == null ? "" : String(t.lembrete_minutos_antes),
    lembrete_destino: t.lembrete_destino ?? "app",
    motivo: t.motivo, como: t.como, porque: t.porque,
    dia_inteiro: t.dia_inteiro, datas_fixas: t.datas_fixas,
    inicio: t.dia_inteiro ? (t.inicio_dia ?? "") : hora(t.inicio),
    fim: t.dia_inteiro ? (t.fim_dia ?? "") : hora(t.fim),
    recorrencia: limparRegra(t.recorrencia), janelas: t.janelas, metas: t.metas.map(({ id, texto, feita }) => ({ id, texto, feita })),
  };
}
