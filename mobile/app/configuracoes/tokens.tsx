import { useState } from "react";
import { Share, Text, View } from "react-native";
import { localNoFuso } from "@dion/nucleo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Campo } from "../../src/comum/Campo";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useAcoesTokens, useTokens, type TokenAcesso } from "../../src/dados/tokens";
import { Subtela } from "../../src/configuracoes/Subtela";
import { mensagem } from "../../src/configuracoes/mensagem";
import { RAIO, useTema } from "../../src/tema";

function data(iso: string, fuso: string) {
  const [d, hora] = localNoFuso(iso, fuso).split("T") as [string, string];
  const [ano, mes, dia] = d.split("-");
  return `${dia}/${mes}/${ano} ${hora}`;
}

export default function Tokens() {
  const t = useTema();
  const online = useOnline();
  const fuso = usePreferencias().data?.dados.fuso ?? "UTC";
  const tokens = useTokens();
  const { criar, revogar } = useAcoesTokens();
  const [nome, setNome] = useState("");
  const [criando, setCriando] = useState(false);
  const [novo, setNovo] = useState<string | null>(null);
  const [revogando, setRevogando] = useState<TokenAcesso | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const executar = async (fn: () => Promise<void>) => {
    setErro(null);
    setOcupado(true);
    try {
      await fn();
    } catch (x) {
      setErro(mensagem(x, "Não foi possível concluir. Tente de novo."));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Subtela titulo="Tokens de acesso" testID="tela-tokens">
      <AvisoOffline />
      <Text style={{ color: t.texto2 }}>Tokens pessoais para agentes MCP (como o James) lerem e criarem tarefas suas.</Text>
      {novo && (
        <View style={{ gap: 8, padding: 12, borderRadius: RAIO, borderWidth: 1, borderColor: t.divisoria, backgroundColor: t.fundo }}>
          <Text accessibilityRole="alert" style={{ color: t.texto, fontWeight: "700" }}>Guarde agora, não será mostrado de novo.</Text>
          <Campo rotulo="Token" value={novo} editable={false} selectTextOnFocus testID="token-novo" />
          <Botao texto="Copiar" aoTocar={() => void Share.share({ message: novo })} />
          <Botao texto="Pronto" secundario aoTocar={() => setNovo(null)} />
        </View>
      )}
      {!novo && criando && (
        <View style={{ gap: 8 }}>
          <Campo rotulo="Nome do token" value={nome} onChangeText={setNome} maxLength={60} autoFocus />
          <Botao
            texto="Criar token"
            desabilitado={!online || ocupado || nome.trim() === ""}
            aoTocar={() =>
              void executar(async () => {
                setNovo(await criar(nome.trim()));
                setNome("");
                setCriando(false);
              })
            }
          />
          <Botao texto="Cancelar" secundario aoTocar={() => setCriando(false)} />
        </View>
      )}
      {!novo && !criando && <Botao texto="Novo token" desabilitado={!online} aoTocar={() => setCriando(true)} />}
      {tokens.data?.length === 0 && <Text style={{ color: t.texto2 }}>Nenhum token ativo.</Text>}
      {tokens.data?.map((k) => (
        <View key={k.id} testID={`token-${k.id}`} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: t.divisoria }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: t.texto, fontWeight: "600" }}>{k.nome}</Text>
            <Text style={{ color: t.texto2, fontSize: 12 }}>{`Criado ${data(k.criado_em, fuso)}`}</Text>
            <Text style={{ color: t.texto2, fontSize: 12 }}>{k.ultimo_uso_em ? `Último uso ${data(k.ultimo_uso_em, fuso)}` : "Nunca usado"}</Text>
          </View>
          <Botao texto="Revogar" secundario desabilitado={!online || ocupado} aoTocar={() => setRevogando(k)} />
        </View>
      ))}
      {tokens.isError && <MensagemErro texto="Não foi possível carregar os tokens." />}
      {erro && <MensagemErro texto={erro} />}
      {revogando && (
        <Confirmacao
          titulo={`Revogar "${revogando.nome}"? Agentes que usam este token perdem o acesso.`}
          itens={[]}
          textoConfirmar="Revogar"
          onCancelar={() => setRevogando(null)}
          onConfirmar={() => {
            const id = revogando.id;
            setRevogando(null);
            void executar(() => revogar(id));
          }}
        />
      )}
    </Subtela>
  );
}
