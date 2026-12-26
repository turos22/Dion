import type { components } from "@dion/api";
import { instanteNoFuso, localNoFuso } from "./datas";

type Tarefa = components["schemas"]["Tarefa"];
type EdicaoTarefa = components["schemas"]["EdicaoTarefa"];
export type Regra = components["schemas"]["Regra"];
export type Janela = components["schemas"]["Janela"];
export type EntradaMeta = components["schemas"]["EntradaMeta"];
type Limpavel = components["schemas"]["CampoLimpavel"];

export type Formulario = {
  nome: string; descricao: string; prioridade: Tarefa["prioridade"]; origem_id: string; categoria_ids: string[]; lembrete: string; lembrete_destino: Tarefa["lembrete_destino"];
  motivo: string; como: string; porque: string;
  dia_inteiro: boolean; datas_fixas: boolean; inicio: string; fim: string;
  recorrencia: Regra | null; janelas: Janela[]; metas: EntradaMeta[];
};

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function diferenca(orig: Formulario, atual: Formulario, fuso: string): EdicaoTarefa {
  const e: EdicaoTarefa = {};
  const limpar: Limpavel[] = [];
  for (const k of ["nome", "descricao", "motivo", "como", "porque", "prioridade"] as const) {
    if (orig[k] !== atual[k]) Object.assign(e, { [k]: atual[k] });
  }
  if (orig.origem_id !== atual.origem_id) {
    if (atual.origem_id) e.origem_id = atual.origem_id;
    else limpar.push("origem_id");
  }
  if (!igual(orig.categoria_ids, atual.categoria_ids)) e.categoria_ids = atual.categoria_ids;
  if (orig.lembrete !== atual.lembrete) {
    if (atual.lembrete === "") limpar.push("lembrete_minutos_antes");
    else e.lembrete_minutos_antes = Number(atual.lembrete);
  }
  if (orig.lembrete_destino !== atual.lembrete_destino) e.lembrete_destino = atual.lembrete_destino;
  if (orig.datas_fixas !== atual.datas_fixas) e.datas_fixas = atual.datas_fixas;

  const chaves = (diaInteiro: boolean) => (diaInteiro ? (["inicio_dia", "fim_dia"] as const) : (["inicio", "fim"] as const));
  const valor = (v: string) => (atual.dia_inteiro ? v : instanteNoFuso(v, fuso));
  const [ki, kf] = chaves(atual.dia_inteiro);
  if (orig.dia_inteiro !== atual.dia_inteiro) {
    e.dia_inteiro = atual.dia_inteiro;
    const [vi, vf] = chaves(orig.dia_inteiro);
    if (orig.inicio) limpar.push(vi);
    if (orig.fim) limpar.push(vf);
    if (atual.inicio) e[ki] = valor(atual.inicio);
    if (atual.fim) e[kf] = valor(atual.fim);
  } else {
    for (const [campo, chave] of [["inicio", ki], ["fim", kf]] as const) {
      if (orig[campo] === atual[campo]) continue;
      if (atual[campo]) e[chave] = valor(atual[campo]);
      else limpar.push(chave);
    }
  }

  if (!igual(orig.recorrencia, atual.recorrencia)) {
    if (atual.recorrencia) e.recorrencia = atual.recorrencia;
    else limpar.push("recorrencia");
  }
  if (!igual(orig.janelas, atual.janelas)) e.janelas = atual.janelas;
  if (!igual(orig.metas, atual.metas)) e.metas = atual.metas;
  if (limpar.length > 0) e.limpar = limpar;
  return e;
}
