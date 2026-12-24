import { useState } from "react";
import { LinhaItem } from "../comum/LinhaItem";
import { Confirmacao } from "../comum/Confirmacao";
import { Secao } from "../comum/Secao";
import { corDoSetor } from "../tema/cores";
import { diasDoMes, formatarDiaLongo, hojeNoFuso } from "../datas";
import { useMes } from "../dados/calendario";
import type { Item } from "../dados/emAberto";
import { useSetores } from "../dados/setores";
import { useAcoesTarefa, useFilaPendente } from "../dados/tarefas";
import { useOnline } from "../dados/leitura";

const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
const MAX_PONTOS = 3;

function mesTitulo(ano: number, mes: number): string {
  const t = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(ano, mes - 1, 1)));
  return t.replace(" de ", " ").replace(/^./, (c) => c.toUpperCase());
}

export function Calendario() {
  const hojeLocal = hojeNoFuso(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [ano, setAno] = useState(() => Number(hojeLocal.slice(0, 4)));
  const [mes, setMes] = useState(() => Number(hojeLocal.slice(5, 7)));
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const consulta = useMes(ano, mes);
  const setores = useSetores().data?.dados ?? [];
  const online = useOnline();
  const pendentes = useFilaPendente();
  const { concluir, marcarOcorrencia } = useAcoesTarefa();
  const [pedido, setPedido] = useState<{ item: Item; quantidade: number } | null>(null);
  const [falha, setFalha] = useState<string | null>(null);

  const corDe = (i: Item) => {
    const indice = setores.findIndex((x) => x.id === i.setor_id);
    return corDoSetor({ cor: i.setor_cor ?? setores[indice]?.cor }, Math.max(0, indice));
  };

  const navegar = (delta: number) => {
    const d = new Date(Date.UTC(ano, mes - 1 + delta, 1));
    setAno(d.getUTCFullYear());
    setMes(d.getUTCMonth() + 1);
    setEscolhido(null);
  };

  if (consulta.isPending) return <div className="carregando" role="status">Carregando…</div>;
  const leitura = consulta.data;
  if (!leitura) return <div className="carregando" role="alert">Não foi possível carregar o Calendário.</div>;

  const { dias, fuso } = leitura.dados;
  const hoje = hojeNoFuso(fuso);
  const selecionado = escolhido ?? (hoje.startsWith(`${ano}-${String(mes).padStart(2, "0")}`) ? hoje : `${ano}-${String(mes).padStart(2, "0")}-01`);
  const porDia = new Map(dias.map((d) => [d.data, d.itens]));
  const itensDoDia = porDia.get(selecionado) ?? [];

  const marcar = async (item: Item) => {
    setFalha(null);
    try {
      if (item.ocorrencia != null) await marcarOcorrencia(item.tarefa_id, selecionado);
      else {
        const r = await concluir(item.tarefa_id);
        if (!r.ok) setPedido({ item, quantidade: r.filhosAbertos });
      }
    } catch {
      setFalha("Não foi possível concluir. Tente de novo.");
    }
  };

  const confirmar = async () => {
    const p = pedido;
    setPedido(null);
    if (!p) return;
    try {
      await concluir(p.item.tarefa_id, true);
    } catch {
      setFalha("Não foi possível concluir. Tente de novo.");
    }
  };

  const hora = (i: Item) => (i.dia_inteiro || !i.hora ? "" : i.hora);

  return (
    <>
      <header className="topo cal-topo">
        <button type="button" className="cal-seta" aria-label="Mês anterior" onClick={() => navegar(-1)}>‹</button>
        <div>
          <h1>{mesTitulo(ano, mes)}</h1>
          <div className="sub">toque num dia para ver as tarefas</div>
        </div>
        <button type="button" className="cal-seta" aria-label="Próximo mês" onClick={() => navegar(1)}>›</button>
        {leitura.desatualizado && <div className="sub">Sem conexão: dados salvos</div>}
      </header>
      <div className="corpo">
        <div className="mes" role="group" aria-label={mesTitulo(ano, mes)}>
          {INICIAIS.map((l, i) => (
            <div key={i} className="h" aria-hidden="true">{l}</div>
          ))}
          {diasDoMes(ano, mes).map(({ data, doMes }) => {
            const itens = porDia.get(data) ?? [];
            const cores = [...new Set(itens.map(corDe))];
            const mais = cores.length > MAX_PONTOS;
            const classes = ["d", doMes ? "" : "fora", data === hoje ? "hoje" : "", data === selecionado ? "sel" : ""].filter(Boolean).join(" ");
            return (
              <button
                key={data}
                type="button"
                className={classes}
                aria-label={formatarDiaLongo(data) + (data.slice(0, 4) !== "" ? ` de ${data.slice(0, 4)}` : "")}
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
        {falha && <p className="erro" role="alert">{falha}</p>}
        <Secao titulo={formatarDiaLongo(selecionado)} contagem={itensDoDia.length} />
        <ul className="lista">
          {itensDoDia.map((i) => (
            <LinhaItem
              key={i.tarefa_id}
              item={i}
              cor={corDe(i)}
              meta={[hora(i), i.caminho[i.caminho.length - 1]].filter(Boolean).join(" · ")}
              pendente={pendentes.has(`${i.tarefa_id}|${selecionado}`)}
              offline={!online}
              onMarcar={() => void marcar(i)}
            />
          ))}
        </ul>
      </div>
      {pedido && (
        <Confirmacao
          titulo={`Concluir ${pedido.item.codigo} mesmo assim?`}
          itens={[`${pedido.quantidade} ${pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={() => void confirmar()}
          onCancelar={() => setPedido(null)}
        />
      )}
    </>
  );
}
