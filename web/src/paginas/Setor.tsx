import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { BarraProgresso } from "../comum/BarraProgresso";
import { Codigo } from "../comum/Codigo";
import { diaMes } from "@dion/nucleo";
import { useOnline } from "../dados/leitura";
import { usePreferencias } from "../dados/preferencias";
import { mensagemErroSetor, useAcoesSetor, useArvore, useCorDoSetor, useTodosSetores, type NoArvore, type Setor as TipoSetor } from "../dados/setores";

const NIVEIS_ABERTOS = 2;

function periodo(no: NoArvore, fuso: string): string {
  const { inicio, fim } = no.tarefa.periodo_efetivo;
  const dm = (iso: string) => diaMes(iso, fuso);
  if (inicio && fim) return `${dm(inicio)} – ${dm(fim)}`;
  return dm((inicio ?? fim) as string);
}

function No({ no, nivel, cor, fuso, fechados, alternar }: { no: NoArvore; nivel: number; cor: string; fuso: string; fechados: Set<string>; alternar: (id: string) => void }) {
  const t = no.tarefa;
  const temFilhos = no.filhos.length > 0;
  const aberto = temFilhos && !fechados.has(t.id);
  const partes = [
    t.periodo_efetivo.inicio || t.periodo_efetivo.fim ? periodo(no, fuso) : "",
    temFilhos ? `${no.filhos.length} ${no.filhos.length === 1 ? "subtarefa" : "subtarefas"}` : "",
  ].filter(Boolean);
  return (
    <li role="none">
      <div role="treeitem" aria-level={nivel} aria-expanded={temFilhos ? aberto : undefined} aria-selected={false} className={t.estado === "aberta" ? "no" : "no concluido"}>
        {temFilhos ? (
          <button type="button" className="no-alternar" aria-label={`${aberto ? "Recolher" : "Expandir"} ${t.nome}`} onClick={() => alternar(t.id)}>
            {aberto ? "▾" : "▸"}
          </button>
        ) : (
          <span className="no-alternar" aria-hidden="true" />
        )}
        <div className="linha-corpo">
          <Link to={`/tarefas/${t.id}`}>{t.nome}</Link>
          <div className="linha-meta">
            <Codigo codigo={t.codigo} cor={cor} />
            {partes.length > 0 && <span className="meta">{partes.join(" · ")}</span>}
          </div>
          {(temFilhos || t.progresso > 0) && <BarraProgresso valor={t.progresso} />}
        </div>
      </div>
      {aberto && (
        <ul role="group" className="no-filhos">
          {no.filhos.map((f) => (
            <No key={f.tarefa.id} no={f} nivel={nivel + 1} cor={cor} fuso={fuso} fechados={fechados} alternar={alternar} />
          ))}
        </ul>
      )}
    </li>
  );
}

function recolhidosIniciais(nos: NoArvore[]): Set<string> {
  const s = new Set<string>();
  const ir = (n: NoArvore, nivel: number) => {
    if (nivel > NIVEIS_ABERTOS) s.add(n.tarefa.id);
    n.filhos.forEach((f) => ir(f, nivel + 1));
  };
  nos.forEach((n) => ir(n, 1));
  return s;
}

function EdicaoSetor({ setor, onFechar }: { setor: TipoSetor; onFechar: () => void }) {
  const { editar } = useAcoesSetor();
  const [nome, setNome] = useState(setor.nome);
  const [descricao, setDescricao] = useState(setor.descricao ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) return setErro("Informe o nome da área.");
    const corpo: { nome?: string; descricao?: string | null } = {};
    if (nome.trim() !== setor.nome.trim()) corpo.nome = nome.trim();
    if (descricao.trim() !== (setor.descricao ?? "").trim()) corpo.descricao = descricao.trim() || null;
    setEnviando(true);
    try {
      if (Object.keys(corpo).length > 0) await editar(setor.id, corpo);
      onFechar();
    } catch (x) {
      setErro(mensagemErroSetor(x));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="cartao-setor" aria-label="Editar área" onSubmit={(e) => void enviar(e)}>
      <label className="campo">
        Nome
        <input value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo">
        Descrição
        <textarea value={descricao} maxLength={280} rows={3} onChange={(e) => setDescricao(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="submit" className="botao" disabled={enviando}>Salvar área</button>
        <button type="button" className="botao secundario" onClick={onFechar}>Cancelar</button>
      </div>
    </form>
  );
}

export function Setor() {
  const { id = "" } = useParams();
  const online = useOnline();
  const prefs = usePreferencias();
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const arvore = useArvore(id);
  const { arquivar, desarquivar } = useAcoesSetor();
  const [alternados, setAlternados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);

  if (arvore.isPending || prefs.isPending) return <div className="carregando" role="status">Carregando…</div>;
  if (!arvore.data || !prefs.data) return <div className="carregando" role="alert">Não foi possível carregar a área.</div>;

  const lista = todos.data?.dados ?? [];
  const setor = lista.find((s) => s.id === id);
  const cor = corDoSetor(id);
  const nos = arvore.data.dados;
  const fechados = new Set(recolhidosIniciais(nos));
  alternados.forEach((a) => (fechados.has(a) ? fechados.delete(a) : fechados.add(a)));
  const alternar = (tid: string) =>
    setAlternados((a) => {
      const n = new Set(a);
      if (!n.delete(tid)) n.add(tid);
      return n;
    });

  const trocar = async () => {
    setErro(null);
    try {
      await (setor?.arquivado ? desarquivar(id) : arquivar(id));
    } catch {
      setErro("Não foi possível alterar a área. Tente de novo.");
    }
  };

  return (
    <>
      <header className="topo">
        <h1>{setor?.nome ?? "Área"}</h1>
        <div className="sub"><Link to="/setores" className="voltar">Áreas</Link>{setor ? ` › ${setor.prefixo}` : ""}</div>
      </header>
      <AvisoOffline />
      <div className="corpo">
        {erro && <p className="erro" role="alert">{erro}</p>}
        {setor?.descricao && !editando && <p className="setor-desc">{setor.descricao}</p>}
        {setor && editando && <EdicaoSetor setor={setor} onFechar={() => setEditando(false)} />}
        <ul role="tree" aria-label="Tarefas da área" className="arvore">
          {nos.map((n) => (
            <No key={n.tarefa.id} no={n} nivel={1} cor={cor} fuso={prefs.data.dados.fuso} fechados={fechados} alternar={alternar} />
          ))}
        </ul>
        {nos.length === 0 && <p className="meta">Nenhuma tarefa nesta área.</p>}
        {setor && !editando && (
          <button type="button" className="botao secundario em-aberto" title={online ? undefined : "Indisponível sem conexão"} disabled={!online} onClick={() => setEditando(true)}>
            Editar área
          </button>
        )}
        {setor && (
          <button type="button" className="botao secundario em-aberto" title={online ? undefined : "Indisponível sem conexão"} disabled={!online} onClick={() => void trocar()}>
            {setor.arquivado ? "Desarquivar área" : "Arquivar área"}
          </button>
        )}
      </div>
    </>
  );
}
