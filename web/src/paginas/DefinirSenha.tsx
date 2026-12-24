import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { exigir } from "@dion/api";
import { useDion } from "../contexto";
import { LayoutPublico, mensagemDeErro } from "../comum/LayoutPublico";

export function DefinirSenha() {
  const { cliente } = useDion();
  const { pathname, search } = useLocation();
  const navegar = useNavigate();
  const redefinir = pathname === "/redefinir-senha";
  const [token] = useState(() => new URLSearchParams(search).get("token") ?? "");

  useEffect(() => {
    if (search) void navegar(pathname, { replace: true });
  }, [search, pathname, navegar]);
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const titulo = redefinir ? "Redefinir senha" : "Definir senha";

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (senha !== confirmar) {
      setErro("As senhas não conferem.");
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      exigir(await cliente.POST("/auth/senha/definir", { body: { token, senha } }));
      setPronto(true);
    } catch (e) {
      setErro(mensagemDeErro(e));
    } finally {
      setEnviando(false);
    }
  }

  if (!token)
    return (
      <LayoutPublico titulo={titulo}>
        <p className="erro" role="alert">Link inválido: falta o token.</p>
        <Link to="/entrar">Voltar para o login</Link>
      </LayoutPublico>
    );

  if (pronto)
    return (
      <LayoutPublico titulo={titulo}>
        <p className="ok" role="status">Senha definida.</p>
        <Link to="/entrar">Entrar</Link>
      </LayoutPublico>
    );

  return (
    <LayoutPublico titulo={titulo}>
      <form onSubmit={enviar} style={{ display: "contents" }}>
        <label className="campo">
          Nova senha
          <input type="password" autoComplete="new-password" required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </label>
        <label className="campo">
          Confirmar senha
          <input type="password" autoComplete="new-password" required value={confirmar} onChange={(e) => setConfirmar(e.target.value)} />
        </label>
        {erro && <p className="erro" role="alert">{erro}</p>}
        <button className="botao" type="submit" disabled={enviando}>
          Salvar senha
        </button>
      </form>
    </LayoutPublico>
  );
}
