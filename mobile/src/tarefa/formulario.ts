import { localNoFuso, type Formulario, type Janela, type Regra } from "@dion/nucleo";
import type { Tarefa } from "../dados/tarefas";

// Igual a deTarefa de web/src/tarefa/formulario.ts.
export function limparRegra(r: Regra | null | undefined): Regra | null {
  if (!r) return null;
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== undefined && v !== "")) as Regra;
}

export function deTarefa(t: Tarefa, fuso: string): Formulario {
  const hora = (iso?: string | null) => (iso ? localNoFuso(iso, fuso) : "");
  return {
    nome: t.nome, descricao: t.descricao, prioridade: t.prioridade, origem_id: t.origem_id ?? "", categoria_ids: [...t.categoria_ids],
    lembrete: t.lembrete_minutos_antes == null ? "" : String(t.lembrete_minutos_antes),
    motivo: t.motivo, como: t.como, porque: t.porque,
    dia_inteiro: t.dia_inteiro, datas_fixas: t.datas_fixas,
    inicio: t.dia_inteiro ? (t.inicio_dia ?? "") : hora(t.inicio),
    fim: t.dia_inteiro ? (t.fim_dia ?? "") : hora(t.fim),
    recorrencia: limparRegra(t.recorrencia), janelas: t.janelas, metas: t.metas.map(({ id, texto, feita }) => ({ id, texto, feita })),
  };
}

export const ERRO_DATA = "Data inválida. Use AAAA-MM-DD.";
export const ERRO_HORA = "Hora inválida. Use HH:MM.";

export function dataValida(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export const horaValida = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export type CamposData = { data: string; hora: string };

export function separar(v: string): CamposData {
  const [data = "", hora = ""] = v.split("T");
  return { data, hora };
}

// Junta data e hora em "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM"; devolve o erro se inválido.
export function juntar(c: CamposData, diaInteiro: boolean): { valor: string } | { erro: string } {
  const data = c.data.trim();
  const hora = c.hora.trim();
  if (!data && (diaInteiro || !hora)) return { valor: "" };
  if (!dataValida(data)) return { erro: ERRO_DATA };
  if (diaInteiro) return { valor: data };
  if (!horaValida(hora)) return { erro: ERRO_HORA };
  return { valor: `${data}T${hora}` };
}

export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const dataBr = (d: string) => d.split("-").reverse().join("/");

export function textoRecorrencia(r: Regra): string {
  const unidade = { diaria: ["dia", "dias"], semanal: ["semana", "semanas"], mensal: ["mês", "meses"] }[r.frequencia];
  const partes = [r.intervalo === 1 ? `A cada ${unidade[0]}` : `A cada ${r.intervalo} ${unidade[1]}`];
  if (r.dias_semana?.length) partes.push(r.dias_semana.map((d) => DIAS[d]).join(", "));
  if (r.dia_mes) partes.push(`dia ${r.dia_mes}`);
  if (r.hora) partes.push(`às ${r.hora}`);
  partes.push(`desde ${dataBr(r.inicio)}`);
  if (r.fim) partes.push(`até ${dataBr(r.fim)}`);
  return partes.join(" · ");
}

export function textoJanela(j: Janela): string {
  return `${j.dias_semana.map((d) => DIAS[d]).join(", ")} · ${j.inicio}–${j.fim}`;
}
