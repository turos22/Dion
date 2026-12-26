import { instanteNoFuso, localNoFuso, type Formulario, type Janela, type Regra } from "@dion/nucleo";
import type { EntradaTarefa, Tarefa } from "../dados/tarefas";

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
    lembrete_destino: t.lembrete_destino ?? "app",
    motivo: t.motivo, como: t.como, porque: t.porque,
    dia_inteiro: t.dia_inteiro, datas_fixas: t.datas_fixas,
    inicio: t.dia_inteiro ? (t.inicio_dia ?? "") : hora(t.inicio),
    fim: t.dia_inteiro ? (t.fim_dia ?? "") : hora(t.fim),
    recorrencia: limparRegra(t.recorrencia), janelas: t.janelas, metas: t.metas.map(({ id, texto, feita }) => ({ id, texto, feita })),
  };
}

export const ERRO_DATA = "Data inválida. Use dd/mm/aaaa.";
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

export function mascaraData(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}

export function mascaraHora(v: string): string {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
}

export function deDataBr(v: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v.trim());
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return dataValida(iso) ? iso : null;
}

export const paraDataBr = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "");

// CamposData com data em dd/mm/aaaa, vindos de "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM".
export function separarBr(v: string): CamposData {
  const c = separar(v);
  return { data: paraDataBr(c.data), hora: c.hora };
}

// Junta data dd/mm/aaaa e hora em "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM"; devolve o erro se inválido.
export function juntar(c: CamposData, diaInteiro: boolean): { valor: string } | { erro: string } {
  const bruta = c.data.trim();
  const hora = c.hora.trim();
  if (!bruta && (diaInteiro || !hora)) return { valor: "" };
  const data = deDataBr(bruta);
  if (!data) return { erro: ERRO_DATA };
  if (diaInteiro) return { valor: data };
  if (!horaValida(hora)) return { erro: ERRO_HORA };
  return { valor: `${data}T${hora}` };
}

export function formularioVazio(): Formulario {
  return {
    nome: "", descricao: "", prioridade: "media", origem_id: "", categoria_ids: [], lembrete: "", lembrete_destino: "app", motivo: "", como: "", porque: "",
    dia_inteiro: true, datas_fixas: false, inicio: "", fim: "", recorrencia: null, janelas: [], metas: [],
  };
}

// Corpo de criação só com o que foi preenchido.
export function entradaDe(f: Formulario, setorId: string, fuso: string): EntradaTarefa {
  const e: EntradaTarefa = { nome: f.nome.trim(), setor_id: setorId };
  if (f.descricao.trim()) e.descricao = f.descricao;
  if (f.prioridade !== "media") e.prioridade = f.prioridade;
  for (const k of ["motivo", "como", "porque"] as const) if (f[k].trim()) e[k] = f[k];
  if (f.metas.length > 0) e.metas = f.metas;
  if (f.lembrete.trim()) {
    e.lembrete_minutos_antes = Number(f.lembrete.trim());
    if (f.lembrete_destino !== "app") e.lembrete_destino = f.lembrete_destino;
  }
  if (f.dia_inteiro) {
    const inicio = f.inicio || f.fim;
    const fim = f.fim || f.inicio;
    if (inicio) Object.assign(e, { dia_inteiro: true, inicio_dia: inicio, fim_dia: fim });
  } else if (f.inicio || f.fim) {
    e.dia_inteiro = false;
    if (f.inicio) e.inicio = instanteNoFuso(f.inicio, fuso);
    if (f.fim) e.fim = instanteNoFuso(f.fim, fuso);
  }
  return e;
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
