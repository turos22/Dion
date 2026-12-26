import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Text } from "react-native";
import { ErroApi } from "@dion/api";
import { localNoFuso } from "@dion/nucleo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useAcoesGoogle, useSituacaoGoogle } from "../../src/dados/integracoes";
import { Subtela } from "../../src/configuracoes/Subtela";
import { Ok } from "../../src/configuracoes/Ok";
import { mensagem } from "../../src/configuracoes/mensagem";
import { useTema } from "../../src/tema";

const RETORNOS: Record<string, { erro: boolean; texto: string }> = {
  conectado: { erro: false, texto: "Google Agenda conectada." },
  negado: { erro: false, texto: "Conexão com o Google cancelada." },
  erro: { erro: true, texto: "Não foi possível conectar. Tente de novo." },
};

function dataHora(iso: string, fuso: string) {
  const [data, hora] = localNoFuso(iso, fuso).split("T") as [string, string];
  const [, mes, dia] = data.split("-");
  return `${dia}/${mes} ${hora}`;
}

export default function Integracoes() {
  const t = useTema();
  const online = useOnline();
  const fuso = usePreferencias().data?.dados.fuso ?? "UTC";
  const situacao = useSituacaoGoogle();
  const { conectar, desconectar, reconsultar } = useAcoesGoogle();
  const { google } = useLocalSearchParams<{ google?: string }>();
  const [retorno, setRetorno] = useState<{ erro: boolean; texto: string } | null>(null);
  // Aberta por deep link (dion://integracoes?google=...): mostra o resultado e re-consulta a situação.
  useEffect(() => {
    if (!google) return;
    setRetorno(RETORNOS[google] ?? null);
    void reconsultar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [google]);
  const [naoConfigurada, setNaoConfigurada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const executar = async (fn: () => Promise<void>) => {
    setErro(null);
    setRetorno(null);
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
    <Subtela titulo="Integrações" testID="tela-integracoes">
      <AvisoOffline />
      <Text style={{ color: t.texto, fontWeight: "700", fontSize: 16 }}>Google Agenda</Text>
      {retorno && (retorno.erro ? <MensagemErro texto={retorno.texto} /> : <Ok texto={retorno.texto} />)}
      {s && !configurada && <Text style={{ color: t.texto2 }}>Não configurada no servidor</Text>}
      {s && configurada && (
        <>
          {s.conectada && (
            <Text style={{ color: t.texto2 }}>{s.ultimo_envio ? `Conectado · último envio ${dataHora(s.ultimo_envio, fuso)}` : "Conectado · nada enviado ainda"}</Text>
          )}
          {s.revogada && <Text style={{ color: t.texto2 }}>Acesso revogado — reconecte</Text>}
          {s.conectada && s.ultimo_erro && <Text style={{ color: t.texto2 }}>{`Último erro: ${s.ultimo_erro}`}</Text>}
          {s.conectada ? (
            <Botao texto="Desconectar" secundario desabilitado={!online || ocupado} aoTocar={() => setConfirmando(true)} />
          ) : (
            <Botao
              texto="Conectar Google Agenda"
              desabilitado={!online || ocupado}
              aoTocar={() => void executar(async () => {
                const r = await conectar();
                if (r) setRetorno(RETORNOS[r] ?? null);
              })}
            />
          )}
        </>
      )}
      {erro && <MensagemErro texto={erro} />}
      {confirmando && (
        <Confirmacao
          titulo="Desconectar o Google Agenda? A agenda Dion continua no Google, mas deixa de ser atualizada."
          itens={[]}
          onCancelar={() => setConfirmando(false)}
          onConfirmar={() => { setConfirmando(false); void executar(desconectar); }}
        />
      )}
    </Subtela>
  );
}
