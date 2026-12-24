import { useState, type FormEvent } from "react";
import { LayoutPublico } from "../comum/LayoutPublico";

export function ConfigurarServidor({ gravar, aoConcluir }: { gravar: (url: string) => Promise<void>; aoConcluir: () => void }) {
  const [url, setUrl] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      await gravar(url.trim());
      aoConcluir();
    } catch (e) {
      setErro((e as { message?: string } | null)?.message || "Não foi possível gravar o endereço.");
      setEnviando(false);
    }
  }

  return (
    <LayoutPublico titulo="Servidor">
      <form onSubmit={(e) => void enviar(e)} style={{ display: "contents" }}>
        <label className="campo">
          Endereço do servidor
          <input type="url" required placeholder="https://dion.exemplo.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {erro && (
          <p className="erro" role="alert">
            {erro}
          </p>
        )}
        <button className="botao" type="submit" disabled={enviando}>
          Continuar
        </button>
      </form>
    </LayoutPublico>
  );
}
