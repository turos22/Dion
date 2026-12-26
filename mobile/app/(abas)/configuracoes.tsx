import { useState, type ReactNode } from "react";
import { Alert, Pressable, Switch, Text, View } from "react-native";
import { Tela } from "../../src/comum/Tela";
import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useRouter } from "expo-router";
import { ErroApi } from "@dion/api";
import { useDion } from "../../src/contexto";
import { useServidor } from "../../src/servidor";
import { gravarUrlServidor, validarUrlServidor } from "../../src/config";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { PainelFila } from "../../src/comum/PainelFila";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { Campo } from "../../src/comum/Campo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { useOnline } from "../../src/dados/leitura";
import { useEu, usePreferencias, useSalvarPreferencias, type Preferencias } from "../../src/dados/preferencias";
import { cancelarNotificacoesDoDion } from "../../src/notificacoes/agendar";
import { usePermissaoNegada } from "../../src/notificacoes/permissao";
import { RAIO, aplicarTema, useTema, type Tema } from "../../src/tema";

const MIN_SENHA = 10;
const TEMAS: { valor: Tema; rotulo: string }[] = [
  { valor: "sistema", rotulo: "Sistema" },
  { valor: "claro", rotulo: "Claro" },
  { valor: "escuro", rotulo: "Escuro" },
];

function mensagem(e: unknown, padrao: string) {
  return e instanceof ErroApi && e.message ? e.message : padrao;
}

function fusoValido(fuso: string) {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

function Cartao({ titulo, children }: { titulo: string; children: ReactNode }) {
  const t = useTema();
  return (
    <View accessibilityLabel={titulo} style={{ borderRadius: RAIO, borderWidth: 1, borderColor: t.divisoria, backgroundColor: t.fundo, padding: 14, gap: 10 }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 16, fontWeight: "700" }}>
        {titulo}
      </Text>
      {children}
    </View>
  );
}

function Ok({ texto }: { texto: string }) {
  const t = useTema();
  return <Text style={{ color: t.primaria }}>{texto}</Text>;
}

function useSair() {
  const { sessao, cache, fila, queryClient, marcarAnonimo, encerrarSincronizacao } = useDion();
  const router = useRouter();
  return async (depois?: () => Promise<void>) => {
    await sessao.sair().catch(() => undefined);
    await encerrarSincronizacao();
    await queryClient.cancelQueries();
    const limpezas = await Promise.allSettled([cache.limparTudo(), fila.limparTudo(), cancelarNotificacoesDoDion()]);
    if (limpezas.some((l) => l.status === "rejected")) console.error("falha ao apagar os dados locais no logout");
    aplicarTema("sistema");
    try {
      await depois?.();
    } finally {
      marcarAnonimo();
      router.replace("/entrar");
      queryClient.clear();
    }
  };
}

function Perfil() {
  const t = useTema();
  const eu = useEu().data;
  if (!eu) return null;
  return (
    <Cartao titulo="Perfil">
      <Text style={{ color: t.texto, fontWeight: "700" }}>{eu.nome}</Text>
      <Text style={{ color: t.texto2 }}>{eu.email}</Text>
    </Cartao>
  );
}

function TrocarSenha({ online }: { online: boolean }) {
  const { cliente } = useDion();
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
    <Cartao titulo="Trocar senha">
      <Campo rotulo="Senha atual" value={atual} onChangeText={setAtual} secureTextEntry autoComplete="current-password" />
      <Campo rotulo="Nova senha" value={nova} onChangeText={setNova} secureTextEntry autoComplete="new-password" />
      {erro && <MensagemErro texto={erro} />}
      {ok && <Ok texto="Senha trocada. As outras sessões foram encerradas." />}
      <Botao texto="Trocar senha" aoTocar={() => void enviar()} desabilitado={enviando || !online || !atual || !nova} />
    </Cartao>
  );
}

function PreferenciasForm({ inicial, online }: { inicial: Preferencias; online: boolean }) {
  const t = useTema();
  const salvar = useSalvarPreferencias();
  const [prefs, setPrefs] = useState(inicial);
  const [salvo, setSalvo] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const negada = usePermissaoNegada();

  const escolherTema = async (tema: Tema) => {
    const anterior = prefs.tema;
    setPrefs((p) => ({ ...p, tema }));
    aplicarTema(tema);
    setErro(null);
    try {
      setSalvo(await salvar({ ...salvo, tema }, false));
    } catch (x) {
      setPrefs((p) => ({ ...p, tema: anterior }));
      aplicarTema(anterior);
      setErro(mensagem(x, "Não foi possível salvar o tema. Tente de novo."));
    }
  };

  const enviar = async () => {
    setErro(null);
    setOk(false);
    const fuso = prefs.fuso.trim();
    if (!fusoValido(fuso)) return setErro("Fuso horário inválido.");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.resumo_horario)) return setErro("Use o horário no formato HH:MM.");
    try {
      setSalvo(await salvar({ ...prefs, fuso }, fuso !== salvo.fuso));
      setOk(true);
    } catch (x) {
      setErro(mensagem(x, "Não foi possível salvar as preferências. Tente de novo."));
    }
  };

  return (
    <Cartao titulo="Preferências">
      <Campo rotulo="Fuso horário" value={prefs.fuso} onChangeText={(fuso) => setPrefs({ ...prefs, fuso })} autoCapitalize="none" />
      <Text style={{ color: t.texto2, fontSize: 13 }}>Tema</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
        {TEMAS.map((x) => {
          const marcado = prefs.tema === x.valor;
          return (
            <Pressable
              key={x.valor}
              accessibilityRole="radio"
              accessibilityLabel={x.rotulo}
              accessibilityState={{ checked: marcado, disabled: !online }}
              disabled={!online}
              onPress={() => void escolherTema(x.valor)}
              style={{ borderRadius: RAIO, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: marcado ? t.primaria : t.superficieSuave }}
            >
              <Text style={{ color: marcado ? "#FFFFFF" : t.texto, fontWeight: "600" }}>{x.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: t.texto }}>Resumo da manhã</Text>
        <Switch accessibilityLabel="Resumo da manhã" value={prefs.resumo_ativo} onValueChange={(resumo_ativo) => setPrefs({ ...prefs, resumo_ativo })} />
      </View>
      {negada && <Text style={{ color: t.texto2, fontSize: 13 }}>Notificações desativadas no Android</Text>}
      <Campo rotulo="Horário do resumo" value={prefs.resumo_horario} onChangeText={(resumo_horario) => setPrefs({ ...prefs, resumo_horario })} keyboardType="numbers-and-punctuation" />
      {erro && <MensagemErro texto={erro} />}
      {ok && <Ok texto="Preferências salvas." />}
      <Botao texto="Salvar preferências" aoTocar={() => void enviar()} desabilitado={!online} />
    </Cartao>
  );
}

function Servidor() {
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
    <Cartao titulo="Servidor">
      <Campo rotulo="Endereço do servidor" value={nova} onChangeText={setNova} autoCapitalize="none" keyboardType="url" />
      {erro && <MensagemErro texto={erro} />}
      <Botao texto="Trocar servidor" aoTocar={() => void trocar()} desabilitado={trocando || !nova.trim()} secundario />
    </Cartao>
  );
}

function Sair() {
  const { fila } = useDion();
  const sair = useSair();
  const [pendentes, setPendentes] = useState<number | null>(null);
  const [saindo, setSaindo] = useState(false);

  const executar = () => {
    setSaindo(true);
    void sair();
  };
  const pedir = async () => {
    const n = (await fila.listar()).length;
    if (n > 0) setPendentes(n);
    else executar();
  };

  return (
    <>
      <Botao texto="Sair" aoTocar={() => void pedir()} desabilitado={saindo} secundario />
      {pendentes !== null && (
        <Confirmacao
          titulo={`${pendentes} ${pendentes === 1 ? "item ainda não enviado será perdido" : "itens ainda não enviados serão perdidos"}. Sair mesmo assim?`}
          itens={[]}
          onCancelar={() => setPendentes(null)}
          onConfirmar={() => {
            setPendentes(null);
            executar();
          }}
        />
      )}
    </>
  );
}

export default function Configuracoes() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const online = useOnline();
  const prefs = usePreferencias();
  return (
    <Tela testID="tela-configuracoes" estiloConteudo={{ padding: 16, gap: 12, paddingBottom: espacoAbas }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 22, fontWeight: "700" }}>
        Configurações
      </Text>
      <AvisoOffline />
      <PainelFila />
      <Perfil />
      <TrocarSenha online={online} />
      {prefs.data && <PreferenciasForm inicial={prefs.data.dados} online={online} />}
      <Servidor />
      <Sair />
    </Tela>
  );
}
