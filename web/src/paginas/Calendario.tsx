import { useState } from "react";
import { LinhaItem } from "../comum/LinhaItem";
import { Confirmacao } from "../comum/Confirmacao";
import { Secao } from "../comum/Secao";
import { corDoSetor } from "../tema/cores";
import { diasDoMes, formatarDiaLongo, hojeNoFuso } from "../datas";
import { useMes } from "../dados/calendario";
import type { Item } from "../dados/emAberto";
import { useSetores } from "../dados/setores";
import { useConclusao, useFilaPendente } from "../dados/tarefas";
import { usePreferencias } from "../dados/preferencias";
import { useOnline } from "../dados/leitura";

const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
const MAX_PONTOS = 3;

function mesTitulo(ano: number, mes: number): string {
  const t = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(ano, mes - 1, 1)));
  return t.replace(" de ", " ").replace(/^./, (c) => c.toUpperCase());
}

type Periodo = { ano: number; mes: number };

const doisDigitos = (n: number) => String(n).padStart(2, "0");

export function Calendario() {
  const prefs = usePreferencias();
  const fuso = prefs.data?.dados.fuso;
  const hoje = fuso ? hojeNoFuso(fuso) : null;
  const [navegado, setNavegado] = useState<Periodo | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const periodo: Periodo | null = navegado ?? (hoje ? { ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) } : null);
  const consulta = useMes(periodo);
  const setoresConsulta = useSetores();
  const setores = setoresConsulta.data?.dados ?? [];
  const online = useOnline();
  const pendentes = useFilaPendente();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();

  const corDe = (i: Item) => {
    const indice = setores.findIndex((x) => x.id === i.setor_id);
    return corDoSetor({ cor: i.setor_cor ?? setores[indice]?.cor }, Math.max(0, indice));
  };

  const navegar = (delta: number) => {
    if (!periodo) return;
    const d = new Date(Date.UTC(periodo.ano, periodo.mes - 1 + delta, 1));
    setNavegado({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
    setEscolhido(null);
  };

  const leitura = consulta.data;
  const prefixo = periodo ? `${periodo.ano}-${doisDigitos(periodo.mes)}` : "";
  const selecionado = escolhido ?? (hoje?.startsWith(prefixo) ? hoje : `${prefixo}-01`);
  const dias = consulta.isPlaceholderData ? [] : (leitura?.dados ?? []);
  const porDia = new Map(dias.map((d) => [d.data, d.itens]));
  const itensDoDia = porDia.get(selecionado) ?? [];
  const titulo = periodo ? mesTitulo(periodo.ano, periodo.mes) : "Calendário";

  const hora = (i: Item) => (i.dia_inteiro || !i.hora ? "" : i.hora);

  return (
    <>
      <header className="topo cal-topo">
        <button type="button" className="cal-seta" aria-label="Mês anterior" disabled={!periodo} onClick={() => navegar(-1)}>‹</button>
        <div>
          <h1>{titulo}</h1>
          <div className="sub">toque num dia para ver as tarefas</div>
        </div>
        <button type="button" className="cal-seta" aria-label="Próximo mês" disabled={!periodo} onClick={() => navegar(1)}>›</button>
        {leitura?.desatualizado && <div className="sub">Sem conexão: dados salvos</div>}
      </header>
      <div className="corpo">
        {!leitura && (consulta.isError || prefs.isError) && <div className="carregando" role="alert">Não foi possível carregar o Calendário.</div>}
        {!leitura && !consulta.isError && !prefs.isError && <div className="carregando" role="status">Carregando…</div>}
        {periodo && leitura && (
        <div className="mes" role="group" aria-label={titulo}>
          {INICIAIS.map((l, i) => (
            <div key={i} className="h" aria-hidden="true">{l}</div>
          ))}
          {diasDoMes(periodo.ano, periodo.mes).map(({ data, doMes }) => {
            const itens = porDia.get(data) ?? [];
            const cores = setoresConsulta.isPending ? [] : [...new Set(itens.map(corDe))];
            const mais = cores.length > MAX_PONTOS;
            const classes = ["d", doMes ? "" : "fora", data === hoje ? "hoje" : "", data === selecionado ? "sel" : ""].filter(Boolean).join(" ");
            return (
              <button
                key={data}
                type="button"
                className={classes}
                aria-label={`${formatarDiaLongo(data)} de ${data.slice(0, 4)}`}
                aria-pressed={data === selecionado}
                onClick={() => setEscolhido(data)}
              >
                {Number(data.slice(8))}
                <span className="pts">
                  {cores.slice(0, MAX_PONTOS).map((c) => (
                    <i key={c} data-testid="ponto" style={{ background: c }} />
                  ))}
                  {mais && <b aria-hidden="true">+</b>}
                </span>
              </button>
            );
          })}
        </div>
        )}
        {falha && <p className="erro" role="alert">{falha}</p>}
        {leitura && <Secao titulo={formatarDiaLongo(selecionado)} contagem={itensDoDia.length} />}
        <ul className="lista">
          {itensDoDia.map((i) => (
            <LinhaItem
              key={i.tarefa_id}
              item={i}
              cor={corDe(i)}
              meta={[hora(i), i.caminho[i.caminho.length - 1]].filter(Boolean).join(" · ")}
              pendente={pendentes.has(`${i.tarefa_id}|${selecionado}`)}
              offline={!online}
              onMarcar={() => void marcar(i, selecionado)}
            />
          ))}
        </ul>
      </div>
      {pedido && (
        <Confirmacao
          titulo={`Concluir ${pedido.item.codigo} mesmo assim?`}
          itens={[`${pedido.quantidade} ${pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={() => void confirmar()}
          onCancelar={cancelar}
        />
      )}
    </>
  );
}
