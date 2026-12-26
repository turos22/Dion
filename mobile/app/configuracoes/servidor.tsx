import { useState } from "react";
import { Alert } from "react-native";
import { useServidor } from "../../src/servidor";
import { gravarUrlServidor, validarUrlServidor } from "../../src/config";
import { Campo } from "../../src/comum/Campo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { Subtela } from "../../src/configuracoes/Subtela";
import { useSair } from "../../src/configuracoes/useSair";

export default function Servidor() {
  const { url, definir } = useServidor();
  const sair = useSair();
  const [nova, setNova] = useState(url ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [trocando, setTrocando] = useState(false);

  const trocar = async () => {
    setErro(null);
    let valida: string;
    try {
      valida = validarUrlServidor(nova);
    } catch (e) {
      return setErro((e as Error).message);
    }
    if (valida === url) return;
    setTrocando(true);
    try {
      await sair(async () => {
        await gravarUrlServidor(valida);
        definir(valida);
      });
    } catch (e) {
      Alert.alert("Não foi possível trocar o servidor.", e instanceof Error ? e.message : String(e));
    } finally {
      setTrocando(false);
    }
  };

  return (
    <Subtela titulo="Servidor" testID="tela-servidor">
      <Campo rotulo="Endereço do servidor" value={nova} onChangeText={setNova} autoCapitalize="none" keyboardType="url" />
      {erro && <MensagemErro texto={erro} />}
      <Botao texto="Trocar servidor" aoTocar={() => void trocar()} desabilitado={trocando || !nova.trim()} secundario />
    </Subtela>
  );
}
