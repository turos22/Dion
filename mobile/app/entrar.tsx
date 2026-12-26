import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { useDion } from "../src/contexto";
import { useServidor } from "../src/servidor";
import { LayoutPublico } from "../src/comum/LayoutPublico";
import { Campo } from "../src/comum/Campo";
import { Botao, MensagemErro } from "../src/comum/Botao";
import { mensagemDeErro } from "../src/comum/mensagemDeErro";

const TEXTOS: Record<string, string> = {
  nao_autenticado: "E-mail ou senha incorretos.",
  limite_tentativas: "Muitas tentativas. Tente de novo em alguns minutos.",
};

function Formulario() {
  const { sessao, marcarAutenticado } = useDion();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    setErro(null);
    setEnviando(true);
    try {
      await sessao.entrar(email.trim(), senha);
      marcarAutenticado();
      router.replace("/inicio");
    } catch (e) {
      setErro(mensagemDeErro(e, TEXTOS));
      setEnviando(false);
    }
  }

  return (
    <LayoutPublico titulo="Entrar">
      <Campo rotulo="E-mail" value={email} onChangeText={setEmail} autoComplete="email" keyboardType="email-address" autoCapitalize="none" />
      <Campo rotulo="Senha" value={senha} onChangeText={setSenha} autoComplete="current-password" secureTextEntry />
      {erro && <MensagemErro texto={erro} />}
      <Botao texto="Entrar" aoTocar={() => void enviar()} desabilitado={enviando} />
    </LayoutPublico>
  );
}

export default function Entrar() {
  const { url } = useServidor();
  return url ? <Formulario /> : <Redirect href="/servidor" />;
}
