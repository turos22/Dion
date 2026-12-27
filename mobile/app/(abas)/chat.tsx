import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, KeyboardAvoidingView, ScrollView, Text, View, type ScrollViewInstance } from "react-native";
import { IconButton, Menu, TextInput } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { useBaseFab } from "../../src/comum/BarraAbas";
import { Cabecalho } from "../../src/comum/Cabecalho";
import { useOnline } from "../../src/dados/leitura";
import { useDion } from "../../src/contexto";
import {
  chaveConversa,
  mensagemErroIA,
  useAcoesChat,
  useConversa,
  useConversas,
  useIADisponivel,
  type PropostaTarefa,
} from "../../src/dados/chat";
import { CartaoProposta } from "../../src/chat/CartaoProposta";
import { TelaVazia } from "../../src/chat/TelaVazia";
import { Digitando } from "../../src/chat/Digitando";
import { sombraCartao, useTema } from "../../src/tema";

type Bolha = { chave: string; papel: "user" | "assistant"; texto: string; propostas: PropostaTarefa[] };

export default function Chat() {
  const t = useTema();
  const online = useOnline();
  const disponivel = useIADisponivel();
  const base = useBaseFab();
  const conversas = useConversas(disponivel && online);
  const acoes = useAcoesChat();
  const { queryClient } = useDion();
  const [conversaId, setConversaId] = useState<string | null>(null);
  const [escolhida, setEscolhida] = useState(false);
  // Conversa aberta pelo usuário que ainda falta trazer do servidor; a criada no envio fica só com o estado local.
  const [carregar, setCarregar] = useState<string | null>(null);
  const detalhe = useConversa(conversaId);
  const [bolhas, setBolhas] = useState<Bolha[]>([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const rolagem = useRef<ScrollViewInstance | null>(null);

  // Abre a conversa mais recente na primeira carga.
  useEffect(() => {
    if (escolhida || !conversas.data) return;
    setEscolhida(true);
    const id = conversas.data[0]?.id ?? null;
    setConversaId(id);
    setCarregar(id);
  }, [conversas.data, escolhida]);

  // Monta as bolhas a partir do servidor; as propostas entram depois da resposta em que surgiram (ordem de criação).
  useEffect(() => {
    if (!detalhe.data || !carregar || detalhe.data.conversa.id !== carregar) return;
    setCarregar(null);
    const lista: Bolha[] = detalhe.data.mensagens.map((m) => ({ chave: String(m.id), papel: m.papel, texto: m.texto, propostas: [] }));
    const ultimaIA = [...lista].reverse().find((b) => b.papel === "assistant");
    if (detalhe.data.propostas.length > 0) {
      if (ultimaIA) ultimaIA.propostas = detalhe.data.propostas;
      else lista.push({ chave: "propostas", papel: "assistant", texto: "", propostas: detalhe.data.propostas });
    }
    setBolhas(lista);
  }, [detalhe.data, carregar]);

  const novaConversa = () => {
    setMenu(false);
    setConversaId(null);
    setCarregar(null);
    setBolhas([]);
    setErro(null);
  };

  const enviar = async (sugestao?: string) => {
    const msg = (sugestao ?? texto).trim();
    if (!msg || enviando) return;
    setErro(null);
    setEnviando(true);
    if (sugestao === undefined) setTexto("");
    const resposta = `r${Date.now()}`;
    setBolhas((b) => [...b, { chave: `u${Date.now()}`, papel: "user", texto: msg, propostas: [] }, { chave: resposta, papel: "assistant", texto: "", propostas: [] }]);
    const mudarResposta = (f: (b: Bolha) => Bolha) => setBolhas((l) => l.map((b) => (b.chave === resposta ? f(b) : b)));
    try {
      const id = conversaId ?? (await acoes.criarConversa()).id;
      if (!conversaId) setConversaId(id);
      await acoes.enviar(id, msg, {
        aoTexto: (trecho) => mudarResposta((b) => ({ ...b, texto: b.texto + trecho })),
        aoProposta: (p) => mudarResposta((b) => ({ ...b, propostas: [...b.propostas, p] })),
      });
    } catch (e) {
      // Saída parcial de uma resposta que falhou é descartada.
      setBolhas((l) => l.filter((b) => b.chave !== resposta || b.propostas.length > 0));
      setErro(mensagemErroIA(e));
    } finally {
      setEnviando(false);
    }
  };

  const atualizarProposta = (p: PropostaTarefa) =>
    setBolhas((l) => l.map((b) => ({ ...b, propostas: b.propostas.map((x) => (x.id === p.id ? p : x)) })));

  const aviso = !online ? "Precisa de internet." : !disponivel ? "O Chat precisa da IA configurada no servidor." : null;

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.fundo2 }} testID="tela-chat">
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: 4, paddingTop: 16 }}>
          <Cabecalho titulo="Chat" />
          {!aviso && (
            <Menu
              visible={menu}
              onDismiss={() => setMenu(false)}
              anchor={<IconButton icon="dots-vertical" accessibilityLabel="Menu do Chat" onPress={() => setMenu(true)} />}
            >
              <Menu.Item leadingIcon="plus" title="Nova conversa" onPress={novaConversa} />
              {(conversas.data ?? []).map((c) => (
                <Menu.Item
                  key={c.id}
                  title={c.titulo || "Sem título"}
                  leadingIcon={c.id === conversaId ? "check" : "chat-outline"}
                  onPress={() => {
                    setMenu(false);
                    setErro(null);
                    setBolhas([]);
                    setConversaId(c.id);
                    setCarregar(c.id);
                    // Descarta o cache para trazer a conversa como está no servidor.
                    queryClient.removeQueries({ queryKey: chaveConversa(c.id) });
                  }}
                />
              ))}
            </Menu>
          )}
        </View>
        {aviso ? (
          <View accessibilityRole="alert" style={{ padding: 16 }}>
            <Text style={{ color: t.texto2, fontSize: 15 }}>{aviso}</Text>
          </View>
        ) : (
          <>
            <ScrollView
              ref={rolagem}
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 16, gap: 10 }}
              onContentSizeChange={() => rolagem.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              {carregar && <ActivityIndicator color={t.primaria} />}
              {bolhas.length === 0 && !carregar && (
                <TelaVazia aoEnviar={(m) => void enviar(m)} aoPreencher={setTexto} />
              )}
              {bolhas.map((b) => {
                const usuario = b.papel === "user";
                const mostrar = b.texto !== "" || (enviando && !usuario && b.propostas.length === 0);
                return (
                  <View key={b.chave} style={{ gap: 8, alignItems: usuario ? "flex-end" : "flex-start" }}>
                    {mostrar && (
                      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8, maxWidth: "88%" }}>
                        {!usuario && (
                          <Image
                            testID="avatar-dion"
                            source={require("../../assets/icone.png")}
                            style={{ width: 28, height: 28, borderRadius: 14 }}
                            accessibilityIgnoresInvertColors
                          />
                        )}
                        <View
                          testID={`bolha-${b.papel}`}
                          style={{
                            flexShrink: 1,
                            borderRadius: 20,
                            borderBottomRightRadius: usuario ? 6 : 20,
                            borderBottomLeftRadius: usuario ? 20 : 6,
                            paddingHorizontal: 14,
                            paddingVertical: 10,
                            backgroundColor: usuario ? t.primaria : t.fundo,
                            ...(usuario ? {} : sombraCartao(t)),
                          }}
                        >
                          {b.texto === "" ? (
                            <Digitando />
                          ) : (
                            <Text selectable style={{ color: usuario ? t.sobrePrimaria : t.texto, fontSize: 15, lineHeight: 21 }}>
                              {b.texto}
                            </Text>
                          )}
                        </View>
                      </View>
                    )}
                    {b.propostas.map((p) => (
                      <CartaoProposta key={p.id} proposta={p} aoMudar={atualizarProposta} />
                    ))}
                  </View>
                );
              })}
              {erro && (
                <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
                  {erro}
                </Text>
              )}
            </ScrollView>
            <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, paddingHorizontal: 12, paddingBottom: base, paddingTop: 6 }}>
              <TextInput
                mode="outlined"
                placeholder="Mensagem"
                accessibilityLabel="Mensagem"
                multiline
                value={texto}
                onChangeText={setTexto}
                style={{ flex: 1, maxHeight: 120 }}
                editable={!enviando}
              />
              <IconButton icon="send" mode="contained" accessibilityLabel="Enviar" disabled={enviando || texto.trim() === ""} onPress={() => void enviar()} />
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
