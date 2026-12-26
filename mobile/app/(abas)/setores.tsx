import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { hojeNoFuso } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { Campo } from "../../src/comum/Campo";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { useEmAberto, type Item } from "../../src/dados/emAberto";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { contarFolhas, mensagemErroSetor, useAcoesSetor, useArvoresEmCache, useCorDoSetor, useTodosSetores, type Setor } from "../../src/dados/setores";
import { useConclusao, useFilaPendente } from "../../src/dados/tarefas";
import { PALETA, RAIO, useTema } from "../../src/tema";

const PREFIXO = /^[A-Za-z]{2,5}$/;

function FormularioSetor({ onCriado }: { onCriado: () => void }) {
  const t = useTema();
  const online = useOnline();
  const { criar } = useAcoesSetor();
  const [nome, setNome] = useState("");
  const [prefixo, setPrefixo] = useState("");
  const [cor, setCor] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const enviar = async () => {
    setErro(null);
    if (!nome.trim()) return setErro("Informe o nome do setor.");
    if (!PREFIXO.test(prefixo)) return setErro("O prefixo deve ter de 2 a 5 letras.");
    setEnviando(true);
    try {
      await criar({ nome: nome.trim(), prefixo: prefixo.toUpperCase(), ...(cor ? { cor } : {}) });
      onCriado();
    } catch (x) {
      setErro(mensagemErroSetor(x));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={{ gap: 10, marginTop: 12, padding: 12, borderRadius: RAIO, backgroundColor: t.superficieSuave }}>
      <Campo rotulo="Nome" value={nome} onChangeText={setNome} />
      <Campo rotulo="Prefixo" value={prefixo} onChangeText={setPrefixo} maxLength={5} autoCapitalize="characters" />
      <View accessibilityRole="radiogroup" accessibilityLabel="Cor" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {PALETA.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="radio"
            accessibilityLabel={`Cor ${c}`}
            accessibilityState={{ checked: cor === c }}
            onPress={() => setCor(c)}
            hitSlop={6}
            style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: cor === c ? 3 : 0, borderColor: t.texto }}
          />
        ))}
      </View>
      {erro && <MensagemErro texto={erro} />}
      <Botao texto="Criar setor" aoTocar={() => void enviar()} desabilitado={enviando || !online} />
    </View>
  );
}

function textoContagem(abertas: number, atrasadas: number): string {
  const a = `${abertas} ${abertas === 1 ? "aberta" : "abertas"}`;
  return atrasadas > 0 ? `${a} · ${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}` : a;
}

function BotaoSuave({ texto, aoTocar, expandido, desabilitado }: { texto: string; aoTocar: () => void; expandido?: boolean; desabilitado?: boolean }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!desabilitado, ...(expandido === undefined ? {} : { expanded: expandido }) }}
      accessibilityHint={desabilitado ? "Indisponível sem conexão" : undefined}
      disabled={desabilitado}
      onPress={aoTocar}
      style={{ marginTop: 12, paddingVertical: 10, borderRadius: RAIO, backgroundColor: t.superficieSuave, alignItems: "center", opacity: desabilitado ? 0.5 : 1 }}
    >
      <Text style={{ color: t.texto, fontWeight: "600" }}>{texto}</Text>
    </Pressable>
  );
}

export default function Setores() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const online = useOnline();
  const prefs = usePreferencias();
  const fuso = prefs.data?.dados.fuso;
  const hoje = fuso ? hojeNoFuso(fuso) : null;
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const lista = todos.data?.dados ?? [];
  const arvores = useArvoresEmCache(lista.map((s) => s.id));
  const { arquivar, desarquivar } = useAcoesSetor();
  const emAberto = useEmAberto();
  const pendentes = useFilaPendente();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [novo, setNovo] = useState(false);
  const [verArquivados, setVerArquivados] = useState(false);
  const [verEmAberto, setVerEmAberto] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);

  if (todos.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!todos.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar os setores.
        </Text>
      </View>
    );
  }

  const ativos = lista.filter((s) => !s.arquivado);
  const arquivados = lista.filter((s) => s.arquivado);
  const abertos = emAberto.data?.dados ?? [];
  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const contagem = (s: Setor) => {
    const arvore = arvores.get(s.id);
    if (!arvore || !fuso || !hoje) return "";
    const c = contarFolhas(arvore, hoje, fuso);
    return textoContagem(c.abertas, c.atrasadas);
  };
  const alternar = async (s: Setor) => {
    setErroAcao(null);
    try {
      await (s.arquivado ? desarquivar(s.id) : arquivar(s.id));
    } catch {
      setErroAcao("Não foi possível alterar o setor. Tente de novo.");
    }
  };
  const linha = (s: Setor) => {
    const rotulo = `${s.arquivado ? "Desarquivar" : "Arquivar"} ${s.nome}`;
    const c = contagem(s);
    return (
      <View key={s.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: t.divisoria }}>
        <Text style={{ color: "#FFFFFF", backgroundColor: corDoSetor(s.id, s.cor), borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, fontFamily: "monospace", fontSize: 11, overflow: "hidden" }}>{s.prefixo}</Text>
        <Pressable accessibilityRole="link" onPress={() => router.push(`/setor/${s.id}`)} style={{ flex: 1 }}>
          <Text style={{ color: t.texto, fontSize: 15, fontWeight: "600" }}>{s.nome}</Text>
          {c !== "" && <Text style={{ color: t.texto2, fontSize: 11, marginTop: 2 }}>{c}</Text>}
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rotulo}
          accessibilityHint={online ? undefined : "Indisponível sem conexão"}
          accessibilityState={{ disabled: !online }}
          disabled={!online}
          onPress={() => void alternar(s)}
          hitSlop={6}
          style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: RAIO, backgroundColor: t.superficieSuave, opacity: online ? 1 : 0.5 }}
        >
          <Text style={{ color: t.texto2, fontSize: 12 }}>{s.arquivado ? "Desarquivar" : "Arquivar"}</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <ScrollView contentContainerStyle={{ paddingBottom: espacoAbas }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            Setores
          </Text>
          <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{`${ativos.length} ${ativos.length === 1 ? "setor" : "setores"}`}</Text>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <AvisoOffline />
          {(erroAcao || falha) && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada, marginBottom: 6 }}>
              {erroAcao ?? falha}
            </Text>
          )}
          {ativos.map(linha)}
          {novo ? <FormularioSetor onCriado={() => setNovo(false)} /> : <BotaoSuave texto="Novo setor" aoTocar={() => setNovo(true)} desabilitado={!online} />}
          {arquivados.length > 0 && (
            <>
              <BotaoSuave texto={`Arquivados (${arquivados.length})`} expandido={verArquivados} aoTocar={() => setVerArquivados((v) => !v)} />
              {verArquivados && arquivados.map(linha)}
            </>
          )}
          <BotaoSuave texto={`Em aberto (${abertos.length})`} expandido={verEmAberto} aoTocar={() => setVerEmAberto((v) => !v)} />
          {verEmAberto &&
            abertos.map((i) => (
              <LinhaItem
                key={i.tarefa_id}
                item={i}
                cor={corDe(i)}
                meta={i.caminho[i.caminho.length - 1] ?? ""}
                pendente={hoje ? pendentes.has(`${i.tarefa_id}|${hoje}`) : false}
                offline={!online}
                onMarcar={() => hoje && void marcar(i, hoje)}
              />
            ))}
        </View>
      </ScrollView>
      {pedido && (
        <Confirmacao
          titulo={`Concluir ${pedido.item.codigo} mesmo assim?`}
          itens={[`${pedido.quantidade} ${pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={() => void confirmar()}
          onCancelar={cancelar}
        />
      )}
    </View>
  );
}
