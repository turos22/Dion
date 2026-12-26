import { useState } from "react";
import { ErroApi } from "@dion/api";
import { useDion } from "../../src/contexto";
import { Campo } from "../../src/comum/Campo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { useOnline } from "../../src/dados/leitura";
import { Subtela } from "../../src/configuracoes/Subtela";
import { Ok } from "../../src/configuracoes/Ok";
import { mensagem } from "../../src/configuracoes/mensagem";

const MIN_SENHA = 10;

export default function TrocarSenha() {
  const { cliente } = useDion();
  const online = useOnline();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    setErro(null);
    setOk(false);
    if (nova.length < MIN_SENHA) return setErro(`A nova senha deve ter ao menos ${MIN_SENHA} caracteres.`);
    setEnviando(true);
    try {
      const r = await cliente.POST("/auth/senha/trocar", { body: { atual, nova } });
      if (!r.response.ok) {
        const e = r.error as { codigo?: string; mensagem?: string } | undefined;
        throw new ErroApi(r.response.status, e?.codigo ?? "desconhecido", e?.mensagem ?? "");
      }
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
    <Subtela titulo="Trocar senha" testID="tela-senha">
      <AvisoOffline />
      <Campo rotulo="Senha atual" value={atual} onChangeText={setAtual} secureTextEntry autoComplete="current-password" />
      <Campo rotulo="Nova senha" value={nova} onChangeText={setNova} secureTextEntry autoComplete="new-password" />
      {erro && <MensagemErro texto={erro} />}
      {ok && <Ok texto="Senha trocada. As outras sessões foram encerradas." />}
      <Botao texto="Trocar senha" aoTocar={() => void enviar()} desabilitado={enviando || !online || !atual || !nova} />
    </Subtela>
  );
}
