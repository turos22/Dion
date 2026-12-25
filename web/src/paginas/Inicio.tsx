import { useState } from "react";
import { Link } from "react-router";
import { LinhaItem as Linha } from "../comum/LinhaItem";
import { Confirmacao } from "../comum/Confirmacao";
import { Secao } from "../comum/Secao";
import { dataLonga, diasEntre, textoVenceu } from "@dion/nucleo";
import { diaDoPrazo, useHoje } from "../dados/hoje";
import { useEmAberto, type Item } from "../dados/emAberto";
import { usePreferencias } from "../dados/preferencias";
import { useCorDoSetor } from "../dados/setores";
import { useConclusao, useCriacoesPendentes, useFilaPendente } from "../dados/tarefas";
import { useOnline } from "../dados/leitura";

export function Inicio() {
  const hoje = useHoje();
  const prefs = usePreferencias();
  const emAberto = useEmAberto();
  const corDoSetor = useCorDoSetor();
  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);
  const online = useOnline();
  const pendentes = useFilaPendente();
  const criacoes = useCriacoesPendentes();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [aberto, setAberto] = useState(false);

  const leitura = hoje.data;
  if (hoje.isPending || (prefs.isPending && !hoje.isError)) return <div className="carregando" role="status">Carregando…</div>;
  if (!leitura || !prefs.data) return <div className="carregando" role="alert">Não foi possível carregar o Início.</div>;
  const dados = leitura.dados;
  const fuso = prefs.data.dados.fuso;
  const abertos = emAberto.data?.dados ?? [];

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
            Dados salvos às {new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(leitura.gravadoEm)}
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
                const prazo = diaDoPrazo(fuso, i);
                const meta = prazo ? textoVenceu(diasEntre(prazo, dados.data)) : "atrasada";
                return <Linha key={i.tarefa_id} item={i} cor={corDe(i)} atrasada meta={meta} pendente={false} offline={!online} onMarcar={() => void marcar(i, dados.data, true)} />;
              })}
            </ul>
          </>
        )}
        {criacoes.length > 0 && (
          <>
            <Secao titulo="Pendentes de envio" contagem={criacoes.length} />
            <ul className="lista">
              {criacoes.map((c) => (
                <li key={c.id} className="linha">
                  <span className="chk" aria-hidden="true" />
                  <div className="linha-corpo">
                    <div>{(c.corpo as { nome: string }).nome}</div>
                    <div className="linha-meta">
                      <span className="meta pendente">pendente de envio</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        <Secao titulo="Para hoje" contagem={dados.do_dia.length} />
        <ul className="lista">
          {dados.do_dia.map((i) => (
            <Linha
              key={i.tarefa_id}
              item={i}
              cor={corDe(i)}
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
              <Linha key={i.tarefa_id} item={i} cor={corDe(i)} meta={pai(i) ?? ""} pendente={chaveOc(i, dados.data)} offline={!online} onMarcar={() => void marcar(i, dados.data)} />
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
          onCancelar={cancelar}
        />
      )}
    </>
  );
}
