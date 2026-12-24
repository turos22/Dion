import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { exigir } from "@dion/api";
import { useDion } from "../contexto";
import { LayoutPublico, mensagemDeErro } from "../comum/LayoutPublico";

export function EsqueciSenha() {
  const { cliente } = useDion();
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pronto, setPronto] = useState(false);
  const [enviando, setEnviando] = useState(false);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      exigir(await cliente.POST("/auth/senha/esqueci", { body: { email: email.trim() } }));
      setPronto(true);
    } catch (e) {
      setErro(mensagemDeErro(e, { limite_tentativas: "Muitas tentativas. Tente de novo em alguns minutos." }));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <LayoutPublico titulo="Esqueci minha senha">
      {pronto ? (
        <p className="ok" role="status">Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.</p>
      ) : (
        <form onSubmit={enviar} style={{ display: "contents" }}>
          <label className="campo">
            E-mail
            <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {erro && <p className="erro" role="alert">{erro}</p>}
          <button className="botao" type="submit" disabled={enviando}>
            Enviar link
          </button>
        </form>
      )}
      <div className="links">
        <Link to="/entrar">Voltar para o login</Link>
      </div>
    </LayoutPublico>
  );
}
