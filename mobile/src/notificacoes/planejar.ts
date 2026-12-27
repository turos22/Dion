import type { Cache } from "@dion/offline";
import { hojeNoFuso, instanteNoFuso } from "@dion/nucleo";
import type { Item } from "../dados/emAberto";
import type { DiaDoMes } from "../dados/calendario";
import type { Hoje } from "../dados/hoje";
import type { Preferencias } from "../dados/preferencias";
import type { Rotina } from "../dados/rotinas";
import type { RecomendacoesDoDia } from "../dados/recomendacoes";

export type TarefaComLembrete = { id: string; nome: string; codigo: string; inicio: string; lembrete_minutos_antes: number };

export type Entrada = {
  agora: Date;
  fuso: string;
  preferencias: { resumo_ativo: boolean; resumo_horario: string };
  diasDoMes: Record<string, Item[]>;
  tarefasComLembrete: TarefaComLembrete[];
  rotinas?: Rotina[];
  // Primeira sugestão da IA de um dia (do cache), acrescentada ao resumo daquele dia.
  sugestao?: { data: string; titulo: string };
};

export type Planejada = { id: string; quando: Date; titulo: string; corpo: string };

const DIAS = 7;
const MAX_ROTINAS = 300;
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

function diaDaSemana(dia: string): number {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

function planejarRotinas(rotinas: Rotina[], agora: Date, fuso: string): Planejada[] {
  const hoje = hojeNoFuso(fuso, agora);
  const saida: Planejada[] = [];
  for (let i = 0; i < DIAS; i++) {
    const dia = somarDias(hoje, i);
    const semana = diaDaSemana(dia);
    for (const r of rotinas) {
      if (!r.ativa || !r.dias_semana.includes(semana) || (i === 0 && r.feita_hoje)) continue;
      for (const h of r.horarios) {
        const quando = new Date(instanteNoFuso(`${dia}T${h}`, fuso));
        if (quando <= agora) continue;
        saida.push({ id: `rotina:${r.id}:${dia}:${h}`, quando, titulo: r.nome, corpo: r.frase || "Hora da rotina." });
      }
    }
  }
  return saida.sort((x, y) => x.quando.getTime() - y.quando.getTime() || x.id.localeCompare(y.id)).slice(0, MAX_ROTINAS);
}

export function planejar({ agora, fuso, preferencias, diasDoMes, tarefasComLembrete, rotinas = [], sugestao }: Entrada): Planejada[] {
  const saida: Planejada[] = [];
  if (preferencias.resumo_ativo) {
    const hoje = hojeNoFuso(fuso, agora);
    for (let i = 0; i <= DIAS && saida.length < DIAS; i++) {
      const dia = somarDias(hoje, i);
      const quando = new Date(instanteNoFuso(`${dia}T${preferencias.resumo_horario}`, fuso));
      if (quando <= agora) continue;
      const extra = sugestao && sugestao.data === dia ? ` · Sugestão: ${sugestao.titulo}` : "";
      saida.push({ id: `resumo:${dia}`, quando, titulo: "Hoje no Dion", corpo: corpoDoResumo(diasDoMes[dia] ?? []) + extra });
    }
  }
  const limite = agora.getTime() + DIAS * MS_DIA;
  for (const t of tarefasComLembrete) {
    const inicio = new Date(t.inicio).getTime();
    const quando = new Date(inicio - t.lembrete_minutos_antes * 60_000);
    if (quando <= agora || inicio > limite) continue;
    saida.push({ id: `lembrete:${t.id}`, quando, titulo: "Lembrete", corpo: t.nome });
  }
  return [...saida, ...planejarRotinas(rotinas, agora, fuso)];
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
  const rotinas = (await cache.ler<Rotina[]>("rotinas"))?.valor ?? [];
  const recs = (await cache.ler<RecomendacoesDoDia>("recomendacoes"))?.valor;
  const primeira = recs?.data === hoje ? recs.itens[0] : undefined;
  const sugestao = primeira ? { data: hoje, titulo: primeira.titulo } : undefined;
  return { agora, fuso: prefs.fuso, preferencias: prefs, diasDoMes, tarefasComLembrete, rotinas, sugestao };
}
