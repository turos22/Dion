import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { AvisoOffline } from "../comum/AvisoOffline";
import { useOnline } from "../dados/leitura";
import { usePreferencias } from "../dados/preferencias";
import { useSetores } from "../dados/setores";
import { SeletorPai } from "../tarefa/SeletorPai";
import { mensagemErroTarefa, useEdicaoTarefa, useUltimoSetor, type EntradaTarefa } from "../dados/tarefas";

export function NovaTarefa() {
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const online = useOnline();
  const setores = useSetores();
  const ultimo = useUltimoSetor();
  const prefs = usePreferencias();
  const { criar } = useEdicaoTarefa();
  const [nome, setNome] = useState("");
  const [setorEscolhido, setSetor] = useState(params.get("setor") ?? "");
  const [data, setData] = useState("");
  const [pai, setPai] = useState(params.get("pai") ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const ativos = (setores.data?.dados ?? []).filter((s) => !s.arquivado);
  const listaCarregada = (setores.data?.dados.length ?? 0) > 0;
  const padrao = ativos.find((s) => s.id === ultimo.data)?.id ?? (listaCarregada ? ativos[0]?.id : ultimo.data) ?? "";
  const setorId = setorEscolhido || padrao;

  const enviar = async (detalhes: boolean) => {
    setErro(null);
    if (!nome.trim() || !setorId) return setErro("Informe o nome e o setor.");
    const corpo: EntradaTarefa = { nome: nome.trim(), setor_id: setorId };
    if (data) Object.assign(corpo, { dia_inteiro: true, inicio_dia: data, fim_dia: data });
    if (online && pai) corpo.pai_id = pai;
    setEnviando(true);
    try {
      const t = await criar(corpo);
      if (t && detalhes) return navegar(`/tarefas/${t.id}`);
      navegar(t && corpo.pai_id ? `/tarefas/${corpo.pai_id}` : "/");
    } catch (e) {
      setErro(mensagemErroTarefa(e, prefs.data?.dados.fuso ?? "UTC"));
    } finally {
      setEnviando(false);
    }
  };

  const aoEnviar = (e: FormEvent) => {
    e.preventDefault();
    void enviar(false);
  };

  return (
    <>
      <header className="topo">
        <h1>Nova tarefa</h1>
        <div className="sub"><Link to="/" className="voltar">Início</Link></div>
      </header>
      <AvisoOffline />
      <div className="corpo">
        <form className="formulario" onSubmit={aoEnviar}>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <label className="campo">
            Nome
            <input value={nome} onChange={(e) => setNome(e.target.value)} autoFocus required />
          </label>
          <label className="campo">
            Setor
            <select value={setorId} onChange={(e) => { setSetor(e.target.value); setPai(""); }}>
              {!ativos.some((s) => s.id === setorId) && setorId && <option value={setorId}>Último usado</option>}
              {ativos.map((s) => (
                <option key={s.id} value={s.id}>{s.nome}</option>
              ))}
            </select>
          </label>
          <label className="campo">
            Data
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          {online && setorId && <SeletorPai setorId={setorId} valor={pai} onMudar={setPai} />}
          {!online && <p className="meta">Sem conexão: a tarefa fica pendente e é enviada quando a conexão voltar.</p>}
          <div className="acoes">
            {online && (
              <button type="button" className="botao secundario" disabled={enviando} onClick={() => void enviar(true)}>
                Criar e ver mais detalhes
              </button>
            )}
            <button type="submit" className="botao" disabled={enviando}>Criar</button>
          </div>
        </form>
      </div>
    </>
  );
}
