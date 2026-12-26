import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { Confirmacao } from "../comum/Confirmacao";
import { LinhaItem } from "../comum/LinhaItem";
import { PALETA } from "@dion/nucleo";
import { hojeNoFuso } from "@dion/nucleo";
import { useEmAberto, type Item } from "../dados/emAberto";
import { useOnline } from "../dados/leitura";
import { usePreferencias } from "../dados/preferencias";
import { contarFolhas, mensagemErroSetor, useAcoesSetor, useArvoresEmCache, useCorDoSetor, useTodosSetores, type Setor } from "../dados/setores";
import { useConclusao, useFilaPendente } from "../dados/tarefas";

const PREFIXO = /^[A-Za-z]{2,5}$/;

function FormularioSetor({ onCriado }: { onCriado: () => void }) {
  const { criar } = useAcoesSetor();
  const [nome, setNome] = useState("");
  const [prefixo, setPrefixo] = useState("");
  const [cor, setCor] = useState<string | null>(null);
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    if (!nome.trim()) return setErro("Informe o nome da área.");
    if (!PREFIXO.test(prefixo)) return setErro("O prefixo deve ter de 2 a 5 letras.");
    setEnviando(true);
    try {
      await criar({ nome: nome.trim(), prefixo: prefixo.toUpperCase(), ...(cor ? { cor } : {}), ...(descricao.trim() ? { descricao: descricao.trim() } : {}) });
      onCriado();
    } catch (x) {
      setErro(mensagemErroSetor(x));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="cartao-setor" onSubmit={(e) => void enviar(e)}>
      <label className="campo">
        Nome
        <input value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label className="campo">
        Prefixo
        <input value={prefixo} maxLength={5} onChange={(e) => setPrefixo(e.target.value)} />
      </label>
      <label className="campo">
        Descrição
        <textarea value={descricao} maxLength={280} rows={2} onChange={(e) => setDescricao(e.target.value)} />
      </label>
      <div role="radiogroup" aria-label="Cor" className="cores">
        {PALETA.map((c) => (
          <label key={c} className={cor === c ? "cor sel" : "cor"} style={{ background: c }}>
            <input type="radio" name="cor" aria-label={`Cor ${c}`} checked={cor === c} onChange={() => setCor(c)} />
          </label>
        ))}
      </div>
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="acoes">
        <button type="submit" className="botao" disabled={enviando}>Criar área</button>
      </div>
    </form>
  );
}

function LinhaSetor({ setor, cor, contagem, online, onAlternar }: { setor: Setor; cor: string; contagem: string; online: boolean; onAlternar: () => void }) {
  const rotulo = `${setor.arquivado ? "Desarquivar" : "Arquivar"} ${setor.nome}`;
  return (
    <li className="setor">
      <span className="tag" style={{ background: cor }}>{setor.prefixo}</span>
      <div className="setor-corpo">
        <Link to={`/setores/${setor.id}`}><b>{setor.nome}</b></Link>
        {setor.descricao && <div className="setor-desc">{setor.descricao}</div>}
        {contagem && <div className="meta">{contagem}</div>}
      </div>
      <button type="button" className="botao secundario" aria-label={rotulo} title={online ? undefined : "Indisponível sem conexão"} disabled={!online} onClick={onAlternar}>
        {setor.arquivado ? "Desarquivar" : "Arquivar"}
      </button>
    </li>
  );
}

function textoContagem(abertas: number, atrasadas: number): string {
  const a = `${abertas} ${abertas === 1 ? "aberta" : "abertas"}`;
  return atrasadas > 0 ? `${a} · ${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}` : a;
}

export function Setores() {
  const online = useOnline();
  const prefs = usePreferencias();
  const fuso = prefs.data?.dados.fuso;
  const hoje = fuso ? hojeNoFuso(fuso) : null;
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const lista = todos.data?.dados ?? [];
  const arvores = useArvoresEmCache(lista.map((s) => s.id));
  const { arquivar, desarquivar } = useAcoesSetor();
  const emAberto = useEmAberto();
  const pendentes = useFilaPendente();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [novo, setNovo] = useState(false);
  const [verArquivados, setVerArquivados] = useState(false);
  const [verEmAberto, setVerEmAberto] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  if (todos.isPending) return <div className="carregando" role="status">Carregando…</div>;
  if (!todos.data) return <div className="carregando" role="alert">Não foi possível carregar as áreas.</div>;

  const ativos = lista.filter((s) => !s.arquivado);
  const arquivados = lista.filter((s) => s.arquivado);
  const abertos = emAberto.data?.dados ?? [];
  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const contagem = (s: Setor) => {
    const arvore = arvores.get(s.id);
    if (!arvore || !fuso || !hoje) return "";
    const c = contarFolhas(arvore, hoje, fuso);
    return textoContagem(c.abertas, c.atrasadas);
  };
  const alternar = async (s: Setor) => {
    setErroAcao(null);
    try {
      await (s.arquivado ? desarquivar(s.id) : arquivar(s.id));
    } catch {
      setErroAcao("Não foi possível alterar a área. Tente de novo.");
    }
  };
  const linha = (s: Setor) => (
    <LinhaSetor key={s.id} setor={s} cor={corDoSetor(s.id, s.cor)} contagem={contagem(s)} online={online} onAlternar={() => void alternar(s)} />
  );

  return (
    <>
      <header className="topo">
        <h1>Áreas</h1>
        <div className="sub">{ativos.length} {ativos.length === 1 ? "área" : "áreas"}</div>
      </header>
      <AvisoOffline />
      <div className="corpo">
        {(erroAcao || falha) && <p className="erro" role="alert">{erroAcao ?? falha}</p>}
        <ul className="lista">{ativos.map(linha)}</ul>
        {novo ? (
          <FormularioSetor onCriado={() => setNovo(false)} />
        ) : (
          <button type="button" className="botao secundario em-aberto" disabled={!online} title={online ? undefined : "Indisponível sem conexão"} onClick={() => setNovo(true)}>
            Nova área
          </button>
        )}
        {arquivados.length > 0 && (
          <>
            <button type="button" className="botao secundario em-aberto" aria-expanded={verArquivados} onClick={() => setVerArquivados((v) => !v)}>
              Arquivados ({arquivados.length})
            </button>
            {verArquivados && <ul className="lista">{arquivados.map(linha)}</ul>}
          </>
        )}
        <button type="button" className="botao secundario" aria-expanded={verEmAberto} onClick={() => setVerEmAberto((v) => !v)}>
          Em aberto ({abertos.length})
        </button>
        {verEmAberto && (
          <ul className="lista">
            {abertos.map((i) => (
              <LinhaItem
                key={i.tarefa_id}
                item={i}
                cor={corDe(i)}
                meta={i.caminho[i.caminho.length - 1] ?? ""}
                pendente={hoje ? pendentes.has(`${i.tarefa_id}|${hoje}`) : false}
                offline={!online}
                onMarcar={() => hoje && void marcar(i, hoje)}
              />
            ))}
          </ul>
        )}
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
