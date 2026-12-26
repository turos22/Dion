import { useState } from "react";
import { useRouter } from "expo-router";
import { gravarUrlServidor } from "../src/config";
import { useServidor } from "../src/servidor";
import { LayoutPublico } from "../src/comum/LayoutPublico";
import { Campo } from "../src/comum/Campo";
import { Botao, MensagemErro } from "../src/comum/Botao";

export default function Servidor() {
  const { definir } = useServidor();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    setErro(null);
    setEnviando(true);
    try {
      definir(await gravarUrlServidor(url));
      router.replace("/entrar");
    } catch (e) {
      setErro((e as { message?: string } | null)?.message || "Não foi possível gravar o endereço.");
      setEnviando(false);
    }
  }

  return (
    <LayoutPublico titulo="Servidor">
      <Campo
        rotulo="Endereço do servidor"
        value={url}
        onChangeText={setUrl}
        placeholder="https://dion.exemplo.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
      />
      {erro && <MensagemErro texto={erro} />}
      <Botao texto="Continuar" aoTocar={() => void enviar()} desabilitado={enviando} />
    </LayoutPublico>
  );
}
