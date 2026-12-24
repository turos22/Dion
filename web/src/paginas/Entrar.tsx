import { useEffect, useRef, useState, type FormEvent } from "react";
import { ehDesktop } from "../desktop";
import { Link, useLocation, useNavigate } from "react-router";
import { useDion } from "../contexto";
import { LayoutPublico, mensagemDeErro } from "../comum/LayoutPublico";

const TEXTOS: Record<string, string> = {
  nao_autenticado: "E-mail ou senha incorretos.",
  limite_tentativas: "Muitas tentativas. Tente de novo em alguns minutos.",
  conta_inexistente: "Esta conta Google não está cadastrada no Dion.",
};

type Google = {
  accounts: {
    id: {
      initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
      renderButton(el: HTMLElement, o: Record<string, unknown>): void;
    };
  };
};

function BotaoGoogle({ clientId, aoCredencial, desabilitado }: { clientId: string; aoCredencial: (t: string) => void; desabilitado: boolean }) {
  const alvo = useRef<HTMLDivElement>(null);
  const callback = useRef(aoCredencial);
  callback.current = aoCredencial;

  useEffect(() => {
    const iniciar = () => {
      const g = (window as unknown as { google?: Google }).google;
      if (!g || !alvo.current) return;
      g.accounts.id.initialize({ client_id: clientId, callback: (r) => callback.current(r.credential) });
      g.accounts.id.renderButton(alvo.current, { theme: "outline", size: "large", text: "signin_with", locale: "pt-BR", width: 300 });
    };
    const src = "https://accounts.google.com/gsi/client";
    let s = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (!s) {
      s = document.createElement("script");
      s.src = src;
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener("load", iniciar);
    iniciar();
    return () => s.removeEventListener("load", iniciar);
  }, [clientId]);

  return (
    <div
      ref={alvo}
      role="group"
      aria-label="Entrar com Google"
      aria-disabled={desabilitado}
      title="Entrar com Google"
      style={desabilitado ? { pointerEvents: "none", opacity: 0.6 } : undefined}
    />
  );
}

export function Entrar() {
  const { sessao, marcarAutenticado } = useDion();
  const navegar = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso ?? null;
  const [erro, setErro] = useState<string | null>(aviso);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    if (aviso) setErro(aviso);
  }, [aviso]);
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

  async function concluir(acao: () => Promise<void>) {
    setErro(null);
    setEnviando(true);
    try {
      await acao();
      marcarAutenticado();
      await navegar("/", { replace: true });
    } catch (e) {
      setErro(mensagemDeErro(e, TEXTOS));
      setEnviando(false);
    }
  }

  function enviar(ev: FormEvent) {
    ev.preventDefault();
    void concluir(() => sessao.entrar(email.trim(), senha));
  }

  return (
    <LayoutPublico titulo="Entrar">
      <form onSubmit={enviar} style={{ display: "contents" }}>
        <label className="campo">
          E-mail
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="campo">
          Senha
          <input type="password" autoComplete="current-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao" type="submit" disabled={enviando}>
          Entrar
        </button>
      </form>
      {clientId && !ehDesktop() && <BotaoGoogle clientId={clientId} desabilitado={enviando} aoCredencial={(t) => void concluir(() => sessao.entrarComGoogle(t))} />}
      <div className="links">
        <Link to="/esqueci-senha">Esqueci minha senha</Link>
      </div>
    </LayoutPublico>
  );
}
