import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { BarraProgresso } from "../comum/BarraProgresso";
import { Codigo } from "../comum/Codigo";
import { Prioridade } from "../comum/Prioridade";
import { Confirmacao } from "../comum/Confirmacao";
import { hojeNoFuso } from "@dion/nucleo";
import { useOnline } from "../dados/leitura";
import { useSituacaoGoogle } from "../dados/integracoes";
import { usePreferencias } from "../dados/preferencias";
import { useCorDoSetor, useSetores } from "../dados/setores";
import {
  afetadasDoConflito, mensagemErroTarefa, useAcoesTarefa, useCategorias, useEdicaoTarefa, useOrigens, useTarefa,
  type EdicaoTarefa, type Tarefa as TipoTarefa,
} from "../dados/tarefas";
import { CamposDatas } from "../tarefa/CamposDatas";
import { CamposJanelas } from "../tarefa/CamposJanelas";
import { CamposRecorrencia } from "../tarefa/CamposRecorrencia";
import { deTarefa, diferenca, type Formulario } from "../tarefa/formulario";
import { Metas } from "../tarefa/Metas";
import { Reflexao } from "../tarefa/Reflexao";
import { SeletorPai } from "../tarefa/SeletorPai";

const DESTINOS = [["app", "App"], ["google", "Google"], ["ambos", "Ambos"]] as const;

const PRIORIDADES = [["baixa", "Baixa"], ["media", "Média"], ["alta", "Alta"], ["urgente", "Urgente"]] as const;

type Pedido =
  | { tipo: "conflito"; corpo: EdicaoTarefa; itens: string[] }
  | { tipo: "excluir" }
  | { tipo: "concluir"; quantidade: number }
  | { tipo: "mover" };

function Mover({ tarefa, onMover, onCancelar }: { tarefa: TipoTarefa; onMover: (setor: string, pai: string) => void; onCancelar: () => void }) {
  const setores = useSetores();
  const [setor, setSetor] = useState(tarefa.setor_id);
  const [pai, setPai] = useState(tarefa.pai_id ?? "");
  return (
    <div className="confirmacao-fundo" onKeyDown={(e) => e.key === "Escape" && onCancelar()}>
      <div className="confirmacao" role="dialog" aria-modal="true" aria-label="Mover tarefa">
        <h2>Mover {tarefa.codigo}</h2>
        <label className="campo">
          Área de destino
          <select value={setor} onChange={(e) => { setSetor(e.target.value); setPai(""); }}>
            {(setores.data?.dados ?? []).filter((s) => !s.arquivado).map((s) => (
              <option key={s.id} value={s.id}>{s.nome}</option>
            ))}
          </select>
        </label>
        <SeletorPai setorId={setor} valor={pai} onMudar={setPai} excluir={tarefa.id} rotulo="Novo pai" />
        <div className="acoes">
          <button type="button" className="botao secundario" onClick={onCancelar}>Cancelar</button>
          <button type="button" className="botao" onClick={() => onMover(setor, pai)}>Mover</button>
        </div>
      </div>
    </div>
  );
}

function Edicao({ tarefa, fuso }: { tarefa: TipoTarefa; fuso: string }) {
  const online = useOnline();
  const navegar = useNavigate();
  const corDoSetor = useCorDoSetor();
  const categorias = useCategorias().data?.dados ?? [];
  const origens = useOrigens().data?.dados ?? [];
  const { editar, mover, cancelar, reabrir, excluir } = useEdicaoTarefa();
  const { concluir } = useAcoesTarefa();
  const googleConectado = useSituacaoGoogle().data?.conectada ?? false;
  const [original] = useState(() => deTarefa(tarefa, fuso));
  const [form, setForm] = useState(original);
  const [erro, setErro] = useState<string | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const mudar = (p: Partial<Formulario>) => setForm((f) => ({ ...f, ...p }));

  const executar = async (acao: () => Promise<unknown>) => {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemErroTarefa(e, fuso));
    } finally {
      setOcupado(false);
    }
  };

  const salvar = (corpo: EdicaoTarefa, confirmar = false) =>
    executar(async () => {
      try {
        await editar(tarefa.id, corpo, confirmar);
      } catch (e) {
        const itens = afetadasDoConflito(e, fuso);
        if (!itens) throw e;
        setPedido({ tipo: "conflito", corpo, itens });
      }
    });

  const aoSalvar = (e: FormEvent) => {
    e.preventDefault();
    const corpo = diferenca(original, form, fuso);
    if (Object.keys(corpo).length > 0) void salvar(corpo);
  };

  const aoConcluir = () =>
    executar(async () => {
      const r = await concluir(tarefa.id);
      if (!r.ok) setPedido({ tipo: "concluir", quantidade: r.filhosAbertos });
    });

  const confirmarPedido = () => {
    const p = pedido;
    setPedido(null);
    if (p?.tipo === "conflito") void salvar(p.corpo, true);
    if (p?.tipo === "concluir") void executar(() => concluir(tarefa.id, true));
    if (p?.tipo === "excluir")
      void executar(async () => {
        await excluir(tarefa.id);
        navegar("/");
      });
  };

  const aberta = tarefa.estado === "aberta";
  const dica = online ? undefined : "Indisponível sem conexão";

  return (
    <>
      <header className="topo">
        <div className="linha-meta">
          <Codigo codigo={tarefa.codigo} cor={corDoSetor(tarefa.setor_id)} />
          <Prioridade valor={tarefa.prioridade} />
          {!aberta && <span className="estado-tag">{tarefa.estado === "concluida" ? "Concluída" : "Cancelada"}</span>}
        </div>
        <h1>{tarefa.nome}</h1>
        <div className="sub">
          {tarefa.pai_id ? <Link to={`/tarefas/${tarefa.pai_id}`} className="voltar">Tarefa pai</Link> : <Link to={`/setores/${tarefa.setor_id}`} className="voltar">Área</Link>}
        </div>
        {(tarefa.tem_filhos || tarefa.progresso > 0) && <BarraProgresso valor={tarefa.progresso} />}
      </header>
      <AvisoOffline />
      <div className="corpo">
        <form className="formulario" onSubmit={aoSalvar}>
          <fieldset className="sem-borda" disabled={!online || ocupado} title={dica}>
            {erro && <p className="erro" role="alert">{erro}</p>}
            <div className="acoes-tarefa">
              {aberta ? (
                <>
                  <button type="button" className="botao" onClick={() => void aoConcluir()}>Concluir</button>
                  <button type="button" className="botao secundario" onClick={() => void executar(() => cancelar(tarefa.id))}>Cancelar tarefa</button>
                </>
              ) : (
                <button type="button" className="botao" onClick={() => void executar(() => reabrir(tarefa.id))}>Reabrir</button>
              )}
              <button type="button" className="botao secundario" onClick={() => setPedido({ tipo: "mover" })}>Mover</button>
              <Link className="botao secundario" to={`/tarefas/nova?pai=${tarefa.id}&setor=${tarefa.setor_id}`} aria-disabled={!online} onClick={(e) => !online && e.preventDefault()}>
                + subtarefa
              </Link>
              <button type="button" className="botao perigo" onClick={() => setPedido({ tipo: "excluir" })}>Excluir</button>
            </div>

            <Reflexao form={form} onMudar={mudar} />

            <fieldset className="grupo">
              <legend>Geral</legend>
              <label className="campo">
                Nome
                <input value={form.nome} onChange={(e) => mudar({ nome: e.target.value })} required />
              </label>
              <label className="campo">
                Descrição
                <textarea rows={3} value={form.descricao} onChange={(e) => mudar({ descricao: e.target.value })} />
              </label>
              <div className="linha-campos">
                <label className="campo">
                  Prioridade
                  <select value={form.prioridade} onChange={(e) => mudar({ prioridade: e.target.value as Formulario["prioridade"] })}>
                    {PRIORIDADES.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
                  </select>
                </label>
                <label className="campo">
                  Origem
                  <select value={form.origem_id} onChange={(e) => mudar({ origem_id: e.target.value })}>
                    <option value="">Nenhuma</option>
                    {origens.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
                  </select>
                </label>
                <label className="campo">
                  Lembrete (minutos antes)
                  <input type="number" min={0} value={form.lembrete} onChange={(e) => mudar({ lembrete: e.target.value })} />
                </label>
                {form.lembrete.trim() !== "" && (
                  <div role="radiogroup" aria-label="Avisar no" className="campo">
                    Avisar no
                    <div className="acoes">
                      {DESTINOS.map(([valor, rotulo]) => (
                        <label key={valor}>
                          <input type="radio" name="lembrete_destino" aria-label={rotulo} disabled={valor !== "app" && !googleConectado} checked={form.lembrete_destino === valor} onChange={() => mudar({ lembrete_destino: valor })} />
                          {" "}{rotulo}
                        </label>
                      ))}
                    </div>
                    {!googleConectado && <span className="meta">Conecte o Google Agenda nas Configurações.</span>}
                  </div>
                )}
              </div>
              {categorias.length > 0 && (
                <div className="campo" role="group" aria-label="Categorias">
                  Categorias
                  <div className="opcoes">
                    {categorias.map((c) => (
                      <label key={c.id} className="opcao">
                        <input
                          type="checkbox"
                          checked={form.categoria_ids.includes(c.id)}
                          onChange={(e) => mudar({ categoria_ids: e.target.checked ? [...form.categoria_ids, c.id] : form.categoria_ids.filter((x) => x !== c.id) })}
                        />
                        {c.nome}
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </fieldset>

            <CamposDatas form={form} temFilhos={tarefa.tem_filhos} periodoEfetivo={tarefa.periodo_efetivo} fuso={fuso} onMudar={mudar} />
            {!tarefa.tem_filhos && <CamposRecorrencia valor={form.recorrencia} hoje={hojeNoFuso(fuso)} onMudar={(r) => mudar({ recorrencia: r })} />}
            <CamposJanelas janelas={form.janelas} onMudar={(j) => mudar({ janelas: j })} />
            <Metas metas={form.metas} onMudar={(m) => mudar({ metas: m })} />

            <div className="acoes">
              <button type="submit" className="botao">Salvar</button>
            </div>
          </fieldset>
        </form>
      </div>
      {pedido?.tipo === "conflito" && (
        <Confirmacao titulo="Ajustar o período das subtarefas?" itens={pedido.itens} onConfirmar={confirmarPedido} onCancelar={() => setPedido(null)} />
      )}
      {pedido?.tipo === "excluir" && (
        <Confirmacao titulo={`Excluir ${tarefa.codigo}${tarefa.tem_filhos ? " e as subtarefas" : ""}?`} itens={[]} onConfirmar={confirmarPedido} onCancelar={() => setPedido(null)} />
      )}
      {pedido?.tipo === "concluir" && (
        <Confirmacao
          titulo={`Concluir ${tarefa.codigo} mesmo assim?`}
          itens={[`${pedido.quantidade} ${pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={confirmarPedido}
          onCancelar={() => setPedido(null)}
        />
      )}
      {pedido?.tipo === "mover" && (
        <Mover
          tarefa={tarefa}
          onCancelar={() => setPedido(null)}
          onMover={(setor, pai) => {
            setPedido(null);
            void executar(() => mover(tarefa.id, pai ? { pai_id: pai } : { setor_id: setor }));
          }}
        />
      )}
    </>
  );
}

export function Tarefa() {
  const { id = "" } = useParams();
  const tarefa = useTarefa(id);
  const prefs = usePreferencias();
  if (tarefa.isPending || prefs.isPending) return <div className="carregando" role="status">Carregando…</div>;
  if (!tarefa.data || !prefs.data) return <div className="carregando" role="alert">Não foi possível carregar a tarefa.</div>;
  const t = tarefa.data.dados;
  return <Edicao key={`${t.id}:${t.alterada_em}`} tarefa={t} fuso={prefs.data.dados.fuso} />;
}
