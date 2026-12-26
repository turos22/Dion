import type { Cache } from "@dion/offline";
import { hojeNoFuso, instanteNoFuso } from "@dion/nucleo";
import type { Item } from "../dados/emAberto";
import type { DiaDoMes } from "../dados/calendario";
import type { Hoje } from "../dados/hoje";
import type { Preferencias } from "../dados/preferencias";

export type TarefaComLembrete = { id: string; nome: string; codigo: string; inicio: string; lembrete_minutos_antes: number };

export type Entrada = {
  agora: Date;
  fuso: string;
  preferencias: { resumo_ativo: boolean; resumo_horario: string };
  diasDoMes: Record<string, Item[]>;
  tarefasComLembrete: TarefaComLembrete[];
};

export type Planejada = { id: string; quando: Date; titulo: string; corpo: string };

const DIAS = 7;
const MS_DIA = 86_400_000;

function somarDias(data: string, n: number): string {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d) + n * MS_DIA).toISOString().slice(0, 10);
}

function corpoDoResumo(itens: Item[]): string {
  if (itens.length === 0) return "Nada agendado para hoje.";
  const nomes = itens.slice(0, 3).map((i) => i.nome).join(", ");
  return `${itens.length} ${itens.length === 1 ? "tarefa" : "tarefas"}: ${nomes}${itens.length > 3 ? "…" : ""}`;
}

export function planejar({ agora, fuso, preferencias, diasDoMes, tarefasComLembrete }: Entrada): Planejada[] {
  const saida: Planejada[] = [];
  if (preferencias.resumo_ativo) {
    const hoje = hojeNoFuso(fuso, agora);
    for (let i = 0; i <= DIAS && saida.length < DIAS; i++) {
      const dia = somarDias(hoje, i);
      const quando = new Date(instanteNoFuso(`${dia}T${preferencias.resumo_horario}`, fuso));
      if (quando <= agora) continue;
      saida.push({ id: `resumo:${dia}`, quando, titulo: "Hoje no Dion", corpo: corpoDoResumo(diasDoMes[dia] ?? []) });
    }
  }
  const limite = agora.getTime() + DIAS * MS_DIA;
  for (const t of tarefasComLembrete) {
    const inicio = new Date(t.inicio).getTime();
    const quando = new Date(inicio - t.lembrete_minutos_antes * 60_000);
    if (quando <= agora || inicio > limite) continue;
    saida.push({ id: `lembrete:${t.id}`, quando, titulo: `Lembrete: ${t.codigo}`, corpo: t.nome });
  }
  return saida;
}

const mesDe = (dia: string) => dia.slice(0, 7);

// Tudo vem do cache (mes:AAAA-MM, hoje, preferencias); ocorrência de recorrente usa id <tarefa>:<dia>.
export async function coletarEntrada(cache: Cache, agora: Date): Promise<Entrada | null> {
  const prefs = (await cache.ler<Preferencias>("preferencias"))?.valor;
  if (!prefs) return null;
  const hoje = hojeNoFuso(prefs.fuso, agora);
  const ultimo = somarDias(hoje, DIAS);
  const diasDoMes: Record<string, Item[]> = {};
  for (const mes of new Set([mesDe(hoje), mesDe(ultimo)])) {
    for (const d of (await cache.ler<DiaDoMes[]>(`mes:${mes}`))?.valor ?? []) diasDoMes[d.data] = d.itens;
  }
  const doHoje = (await cache.ler<Hoje>("hoje"))?.valor;
  if (doHoje && doHoje.data === hoje) diasDoMes[hoje] = doHoje.do_dia;

  const lembretes = new Map<string, TarefaComLembrete>();
  for (const [dia, itens] of Object.entries(diasDoMes).sort(([x], [y]) => x.localeCompare(y))) {
    if (dia < hoje || dia > ultimo) continue;
    for (const i of itens) {
      if (!i.inicio || i.lembrete_minutos_antes == null || i.lembrete_destino === "google" || i.atrasada || (i.ocorrencia != null && i.ocorrencia !== "pendente")) continue;
      const id = i.ocorrencia != null ? `${i.tarefa_id}:${dia}` : i.tarefa_id;
      lembretes.set(id, { id, nome: i.nome, codigo: i.codigo, inicio: i.inicio, lembrete_minutos_antes: i.lembrete_minutos_antes });
    }
  }
  const tarefasComLembrete = [...lembretes.values()];
  return { agora, fuso: prefs.fuso, preferencias: prefs, diasDoMes, tarefasComLembrete };
}
