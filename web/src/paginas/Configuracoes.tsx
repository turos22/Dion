import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { localNoFuso } from "@dion/nucleo";
import { ErroApi } from "@dion/api";
import { useDion } from "../contexto";
import { AvisoOffline } from "../comum/AvisoOffline";
import { Confirmacao } from "../comum/Confirmacao";
import { useOnline } from "../dados/leitura";
import { usePreferencias, useSalvarPreferencias, type Preferencias } from "../dados/preferencias";
import { useCategorias, useOrigens } from "../dados/tarefas";
import { useAcoesGoogle, useSituacaoGoogle } from "../dados/integracoes";
import { useAcoesCadastro, useEu, type Cadastro } from "../dados/cadastros";
import { aplicarTema, type Tema } from "../tema/aplicar";

const MIN_SENHA = 10;
const TEMAS: { valor: Tema; rotulo: string }[] = [
  { valor: "sistema", rotulo: "Sistema" },
  { valor: "claro", rotulo: "Claro" },
  { valor: "escuro", rotulo: "Escuro" },
];

function mensagem(e: unknown, padrao: string) {
  return e instanceof ErroApi && e.message ? e.message : padrao;
}

function Perfil() {
  const eu = useEu().data?.dados;
  if (!eu) return null;
  return (
    <section className="cartao-setor" aria-label="Perfil">
      <h2>Perfil</h2>
      <p><b>{eu.nome}</b></p>
      <p className="meta">{eu.email}</p>
      {eu.google_vinculado && <p className="meta">Google vinculado</p>}
    </section>
  );
}

function TrocarSenha({ online }: { online: boolean }) {
  const { cliente } = useDion();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setOk(false);
    if (nova.length < MIN_SENHA) return setErro(`A nova senha deve ter ao menos ${MIN_SENHA} caracteres.`);
    setEnviando(true);
    try {
      const r = await cliente.POST("/auth/senha/trocar", { body: { atual, nova } });
      if (!r.response.ok) throw new ErroApi(r.response.status, (r.error as { codigo?: string })?.codigo ?? "desconhecido", (r.error as { mensagem?: string })?.mensagem ?? "");
      setAtual("");
      setNova("");
      setOk(true);
    } catch (x) {
      setErro(mensagem(x, "Não foi possível trocar a senha. Tente de novo."));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form className="cartao-setor" aria-label="Trocar senha" onSubmit={(e) => void enviar(e)}>
      <h2>Trocar senha</h2>
      <label className="campo">
        Senha atual
        <input type="password" autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} />
      </label>
      <label className="campo">
        Nova senha
        <input type="password" autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok" role="status">Senha trocada. As outras sessões foram encerradas.</p>}
      <div className="acoes">
        <button type="submit" className="botao" disabled={enviando || !online || !atual || !nova}>Trocar senha</button>
      </div>
    </form>
  );
}

function PreferenciasForm({ inicial, online }: { inicial: Preferencias; online: boolean }) {
  const salvar = useSalvarPreferencias();
  const [prefs, setPrefs] = useState(inicial);
  const [salvo, setSalvo] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const fusos = Intl.supportedValuesOf("timeZone");
  if (!fusos.includes(prefs.fuso)) fusos.unshift(prefs.fuso);

  const escolherTema = async (tema: Tema) => {
    const anterior = prefs.tema;
    setPrefs((p) => ({ ...p, tema }));
    aplicarTema(tema);
    setErro(null);
    try {
      const s = await salvar({ ...salvo, tema }, false);
      setSalvo(s);
    } catch (x) {
      setPrefs((p) => ({ ...p, tema: anterior }));
      aplicarTema(anterior);
      setErro(mensagem(x, "Não foi possível salvar o tema. Tente de novo."));
    }
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro(null);
    setOk(false);
    try {
      const s = await salvar(prefs, prefs.fuso !== salvo.fuso);
      setSalvo(s);
      setOk(true);
    } catch (x) {
      setErro(mensagem(x, "Não foi possível salvar as preferências. Tente de novo."));
    }
  };

  return (
    <form className="cartao-setor" aria-label="Preferências" onSubmit={(e) => void enviar(e)}>
      <h2>Preferências</h2>
      <label className="campo">
        Fuso horário
        <select value={prefs.fuso} onChange={(e) => setPrefs({ ...prefs, fuso: e.target.value })}>
          {fusos.map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
      </label>
      <div role="radiogroup" aria-label="Tema" className="campo">
        Tema
        <div className="acoes">
          {TEMAS.map((t) => (
            <label key={t.valor}>
              <input type="radio" name="tema" aria-label={t.rotulo} disabled={!online} checked={prefs.tema === t.valor} onChange={() => void escolherTema(t.valor)} />
              {" "}{t.rotulo}
            </label>
          ))}
        </div>
      </div>
      <label>
        <input type="checkbox" checked={prefs.resumo_ativo} onChange={(e) => setPrefs({ ...prefs, resumo_ativo: e.target.checked })} />
        {" "}Resumo da manhã (no celular, fase 1c)
      </label>
      <label className="campo">
        Horário do resumo
        <input type="time" value={prefs.resumo_horario} onChange={(e) => setPrefs({ ...prefs, resumo_horario: e.target.value })} />
      </label>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {ok && <p className="ok" role="status">Preferências salvas.</p>}
      <div className="acoes">
        <button type="submit" className="botao" disabled={!online}>Salvar preferências</button>
      </div>
    </form>
  );
}

function Cadastros({ tipo, titulo, singular, itens, online }: { tipo: Cadastro; titulo: string; singular: string; itens: { id: string; nome: string }[]; online: boolean }) {
  const { criar, renomear, excluir } = useAcoesCadastro(tipo);
  const [novo, setNovo] = useState("");
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null);
  const [excluindo, setExcluindo] = useState<{ id: string; nome: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const executar = async (fn: () => Promise<void>) => {
    setErro(null);
    try {
      await fn();
    } catch (x) {
      setErro(mensagem(x, "Não foi possível concluir. Tente de novo."));
    }
  };

  return (
    <section className="cartao-setor" aria-label={titulo}>
      <h2>{titulo}</h2>
      <ul className="lista">
        {itens.map((i) => (
          <li key={i.id} className="setor">
            {editando?.id === i.id ? (
              <>
                <input aria-label={`Novo nome de ${i.nome}`} value={editando.nome} onChange={(e) => setEditando({ id: i.id, nome: e.target.value })} />
                <button type="button" className="botao" disabled={!editando.nome.trim()} onClick={() => void executar(async () => { await renomear(i.id, editando.nome.trim()); setEditando(null); })}>Salvar</button>
                <button type="button" className="botao secundario" onClick={() => setEditando(null)}>Cancelar</button>
              </>
            ) : (
              <>
                <div className="setor-corpo"><b>{i.nome}</b></div>
                <button type="button" className="botao secundario" aria-label={`Renomear ${singular} ${i.nome}`} disabled={!online} onClick={() => setEditando({ id: i.id, nome: i.nome })}>Renomear</button>
                <button type="button" className="botao secundario" aria-label={`Excluir ${singular} ${i.nome}`} disabled={!online} onClick={() => setExcluindo(i)}>Excluir</button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form className="acoes" onSubmit={(e) => { e.preventDefault(); if (novo.trim()) void executar(async () => { await criar(novo.trim()); setNovo(""); }); }}>
        <input aria-label={`Nova ${singular}`} value={novo} onChange={(e) => setNovo(e.target.value)} />
        <button type="submit" className="botao" disabled={!online || !novo.trim()}>{`Adicionar ${singular}`}</button>
      </form>
      {erro && <p className="erro" role="alert">{erro}</p>}
      {excluindo && (
        <Confirmacao
          titulo={`Excluir ${singular} "${excluindo.nome}"?`}
          itens={[]}
          onCancelar={() => setExcluindo(null)}
          onConfirmar={() => {
            const alvo = excluindo;
            setExcluindo(null);
            void executar(() => excluir(alvo.id));
          }}
        />
      )}
    </section>
  );
}

const RETORNOS: Record<string, { papel: "status" | "alert"; texto: string }> = {
  conectado: { papel: "status", texto: "Google Agenda conectada." },
  negado: { papel: "status", texto: "Conexão com o Google cancelada." },
  erro: { papel: "alert", texto: "Não foi possível conectar. Tente de novo." },
};

function dataHora(iso: string, fuso: string) {
  const [data, hora] = localNoFuso(iso, fuso).split("T") as [string, string];
  const [, mes, dia] = data.split("-");
  return `${dia}/${mes} ${hora}`;
}

function Integracoes({ online, fuso }: { online: boolean; fuso: string }) {
  const [params, setParams] = useSearchParams();
  const [retorno] = useState(() => RETORNOS[params.get("google") ?? ""] ?? null);
  const situacao = useSituacaoGoogle();
  const { conectar, desconectar } = useAcoesGoogle();
  const [naoConfigurada, setNaoConfigurada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (params.has("google")) setParams((p) => { p.delete("google"); return p; }, { replace: true });
  }, [params, setParams]);

  const executar = async (fn: () => Promise<void>) => {
    setErro(null);
    setOcupado(true);
    try {
      await fn();
    } catch (x) {
      if (x instanceof ErroApi && x.codigo === "integracao_nao_configurada") setNaoConfigurada(true);
      else setErro(mensagem(x, "Não foi possível concluir. Tente de novo."));
    } finally {
      setOcupado(false);
    }
  };

  const s = situacao.data;
  const configurada = s?.configurada && !naoConfigurada;
  return (
    <section className="cartao-setor" aria-label="Integrações">
      <h2>Integrações</h2>
      <p><b>Google Agenda</b></p>
      {retorno && <p className={retorno.papel === "alert" ? "erro" : "ok"} role={retorno.papel}>{retorno.texto}</p>}
      {s && !configurada && <p className="meta">Não configurada no servidor</p>}
      {s && configurada && (
        <>
          {s.conectada && <p className="meta">{s.ultimo_envio ? `Conectado · último envio ${dataHora(s.ultimo_envio, fuso)}` : "Conectado · nada enviado ainda"}</p>}
          {s.revogada && <p className="meta">Acesso revogado — reconecte</p>}
          {s.conectada && s.ultimo_erro && <p className="meta">Último erro: {s.ultimo_erro}</p>}
          <div className="acoes">
            {s.conectada ? (
              <button type="button" className="botao secundario" disabled={!online || ocupado} onClick={() => setConfirmando(true)}>Desconectar</button>
            ) : (
              <button type="button" className="botao" disabled={!online || ocupado} onClick={() => void executar(conectar)}>Conectar Google Agenda</button>
            )}
          </div>
        </>
      )}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {confirmando && (
        <Confirmacao
          titulo="Desconectar o Google Agenda? A agenda Dion continua no Google, mas deixa de ser atualizada."
          itens={[]}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => { setConfirmando(false); void executar(desconectar); }}
        />
      )}
    </section>
  );
}

function Sair() {
  const { sessao, cache, fila, queryClient, marcarAnonimo, encerrarSincronizacao } = useDion();
  const navegar = useNavigate();
  const [pendentes, setPendentes] = useState<number | null>(null);
  const [saindo, setSaindo] = useState(false);

  const sair = async () => {
    setSaindo(true);
    await encerrarSincronizacao();
    await queryClient.cancelQueries();
    await sessao.sair().catch(() => undefined);
    marcarAnonimo();
    aplicarTema("sistema");
    const limpezas = await Promise.allSettled([cache.limparTudo(), fila.limparTudo()]);
    const falhou = limpezas.some((l) => l.status === "rejected");
    if (falhou) console.error("falha ao apagar os dados locais no logout");
    await navegar("/entrar", { replace: true, state: falhou ? { aviso: "Não foi possível apagar os dados locais deste aparelho." } : null });
    queryClient.clear();
  };

  const pedir = async () => {
    const n = (await fila.listar()).length;
    if (n > 0) setPendentes(n);
    else await sair();
  };

  return (
    <section className="cartao-setor" aria-label="Sessão">
      <div className="acoes">
        <button type="button" className="botao secundario" disabled={saindo} onClick={() => void pedir()}>Sair</button>
      </div>
      {pendentes !== null && (
        <Confirmacao
          titulo={`${pendentes} ${pendentes === 1 ? "item ainda não enviado será perdido" : "itens ainda não enviados serão perdidos"}. Sair mesmo assim?`}
          itens={[]}
          onCancelar={() => setPendentes(null)}
          onConfirmar={() => { setPendentes(null); void sair(); }}
        />
      )}
    </section>
  );
}

export function Configuracoes() {
  const online = useOnline();
  const prefs = usePreferencias();
  const categorias = useCategorias();
  const origens = useOrigens();

  return (
    <>
      <header className="topo">
        <h1>Configurações</h1>
      </header>
      <AvisoOffline />
      <div className="corpo">
        <Perfil />
        <TrocarSenha online={online} />
        {prefs.data && <PreferenciasForm inicial={prefs.data.dados} online={online} />}
        <Integracoes online={online} fuso={prefs.data?.dados.fuso ?? "UTC"} />
        <Cadastros tipo="categorias" titulo="Categorias" singular="categoria" itens={categorias.data?.dados ?? []} online={online} />
        <Cadastros tipo="origens" titulo="Origens" singular="origem" itens={origens.data?.dados ?? []} online={online} />
        <Sair />
      </div>
    </>
  );
}
