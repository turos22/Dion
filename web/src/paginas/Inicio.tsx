import { useState } from "react";
import { Link } from "react-router";
import { BarraProgresso } from "../comum/BarraProgresso";
import { Codigo } from "../comum/Codigo";
import { Confirmacao } from "../comum/Confirmacao";
import { Secao } from "../comum/Secao";
import { corDoSetor } from "../tema/cores";
import { dataLonga, diasEntre, textoVenceu } from "../datas";
import { diaDoPrazo, useHoje } from "../dados/hoje";
import { useEmAberto, type Item } from "../dados/emAberto";
import { useAcoesTarefa, useFilaPendente } from "../dados/tarefas";
import { useOnline } from "../dados/leitura";

type Pedido = { item: Item; quantidade: number };

function Linha({
  item, meta, atrasada, pendente, offline, onMarcar,
}: {
  item: Item; meta: string; atrasada?: boolean; pendente: boolean; offline: boolean; onMarcar: () => void;
}) {
  const recorrente = item.ocorrencia != null;
  const feita = item.ocorrencia === "feita";
  const bloqueado = pendente || feita || (offline && !recorrente);
  const rotulo = recorrente ? `Marcar como feita: ${item.nome}` : `Concluir ${item.nome}`;
  const dica = offline && !recorrente ? "Indisponível sem conexão" : undefined;
  return (
    <li className="linha">
      <button type="button" className={atrasada ? "chk atrasada" : "chk"} aria-label={rotulo} title={dica} disabled={bloqueado} onClick={onMarcar}>
        {(feita || pendente) && "✓"}
      </button>
      <div className="linha-corpo">
        <div>{item.nome}</div>
        <div className="linha-meta">
          <Codigo codigo={item.codigo} cor={corDoSetor({ cor: item.setor_cor }, 0)} />
          {meta && <span className={atrasada ? "atrmeta" : "meta"}>{meta}</span>}
          {pendente && <span className="meta pendente">pendente de envio</span>}
        </div>
        {item.progresso > 0 && <BarraProgresso valor={item.progresso} />}
      </div>
    </li>
  );
}

export function Inicio() {
  const hoje = useHoje();
  const emAberto = useEmAberto();
  const online = useOnline();
  const pendentes = useFilaPendente();
  const { concluir, marcarOcorrencia } = useAcoesTarefa();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [aberto, setAberto] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);

  const leitura = hoje.data;
  if (hoje.isPending) return <div className="carregando" role="status">Carregando…</div>;
  if (!leitura) return <div className="carregando" role="alert">Não foi possível carregar o Início.</div>;
  const dados = leitura.dados;
  const abertos = emAberto.data?.dados ?? [];

  const marcar = async (item: Item, dataOcorrencia: string) => {
    setFalha(null);
    try {
      if (item.ocorrencia != null) await marcarOcorrencia(item.tarefa_id, dataOcorrencia);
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
  const pai = (i: Item) => i.caminho[i.caminho.length - 1];
  const chaveOc = (i: Item, d: string) => pendentes.has(`${i.tarefa_id}|${d}`);

  return (
    <>
      <header className="topo">
        <h1>Hoje</h1>
        <div className="sub">{dataLonga(dados.data)}</div>
        <div className="kpis">
          <div><b>{dados.do_dia.length}</b>para hoje</div>
          <div><b>{dados.atrasadas.length}</b>atrasadas</div>
          <div><b>{abertos.length}</b>em aberto</div>
        </div>
        {leitura.desatualizado && leitura.gravadoEm && (
          <div className="sub">
            Dados salvos às {new Intl.DateTimeFormat("pt-BR", { timeZone: dados.fuso, hour: "2-digit", minute: "2-digit" }).format(leitura.gravadoEm)}
          </div>
        )}
      </header>
      <div className="corpo">
        {falha && <p className="erro" role="alert">{falha}</p>}
        {dados.atrasadas.length > 0 && (
          <>
            <Secao titulo="Atrasadas" contagem={dados.atrasadas.length} variante="atrasada" />
            <ul className="lista bloco-atrasadas">
              {dados.atrasadas.map((i) => {
                const prazo = diaDoPrazo(dados, i.tarefa_id);
                const meta = prazo ? textoVenceu(diasEntre(prazo, dados.data)) : "atrasada";
                const d = prazo ?? dados.data;
                return <Linha key={i.tarefa_id} item={i} atrasada meta={meta} pendente={chaveOc(i, d)} offline={!online} onMarcar={() => void marcar(i, d)} />;
              })}
            </ul>
          </>
        )}
        <Secao titulo="Para hoje" contagem={dados.do_dia.length} />
        <ul className="lista">
          {dados.do_dia.map((i) => (
            <Linha
              key={i.tarefa_id}
              item={i}
              meta={[hora(i), pai(i)].filter(Boolean).join(" · ")}
              pendente={chaveOc(i, dados.data)}
              offline={!online}
              onMarcar={() => void marcar(i, dados.data)}
            />
          ))}
        </ul>
        <button type="button" className="botao secundario em-aberto" aria-expanded={aberto} onClick={() => setAberto((a) => !a)}>
          Em aberto ({abertos.length})
        </button>
        {aberto && (
          <ul className="lista">
            {abertos.map((i) => (
              <Linha key={i.tarefa_id} item={i} meta={pai(i) ?? ""} pendente={false} offline={!online} onMarcar={() => void marcar(i, dados.data)} />
            ))}
          </ul>
        )}
      </div>
      <Link to="/tarefas/nova" className="fab" aria-label="Nova tarefa">+</Link>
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
