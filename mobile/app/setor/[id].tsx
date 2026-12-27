import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { COR_PRIORIDADE, diaMes, hojeNoFuso } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { BarraProgresso } from "../../src/comum/BarraProgresso";
import { CheckAnimado } from "../../src/comum/CheckAnimado";
import Animated from "react-native-reanimated";
import { saidaEncolhe, transicaoLista, vibrarLeve } from "../../src/comum/movimento";
import { DialogosConclusao } from "../../src/comum/DialogosConclusao";
import { FormularioArea } from "../../src/comum/FormularioArea";
import { Tela } from "../../src/comum/Tela";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useAcoesSetor, useArvore, useCorDoSetor, useTodosSetores, type NoArvore } from "../../src/dados/setores";
import { useConclusao } from "../../src/dados/tarefas";
import type { Item } from "../../src/dados/emAberto";
import { RAIO, sombraCartao, useTema } from "../../src/tema";

const RECUO = 16;

type Tarefa = NoArvore["tarefa"];

// Nó da árvore nunca é ocorrência de recorrente: conclui a tarefa em si.
function itemDe(tf: Tarefa, setorNome: string, setorCor: string | null | undefined): Item {
  return {
    tarefa_id: tf.id, codigo: tf.codigo, nome: tf.nome, caminho: [], setor_id: tf.setor_id, setor_nome: setorNome, setor_cor: setorCor,
    prioridade: tf.prioridade, dia_inteiro: tf.dia_inteiro, dia_do_prazo: false, atrasada: false, ocorrencia: null, progresso: tf.progresso,
    lembrete_destino: tf.lembrete_destino,
  };
}

function CaixaConcluir({ tf, cor, online, onPress, concluindo = false }: { tf: Tarefa; cor: string; online: boolean; onPress: () => void; concluindo?: boolean }) {
  const aberta = tf.estado === "aberta";
  const bloqueado = !aberta || !online || concluindo;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Concluir ${tf.nome}`}
      accessibilityHint={!online && aberta ? "Indisponível sem conexão" : undefined}
      accessibilityState={{ disabled: bloqueado }}
      disabled={bloqueado}
      onPress={() => {
        vibrarLeve();
        onPress();
      }}
      style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: bloqueado && aberta && !concluindo ? 0.5 : 1 }}
    >
      <CheckAnimado marcado={!aberta || concluindo} cor={cor} />
    </Pressable>
  );
}

function periodo(no: NoArvore, fuso: string): string {
  const { inicio, fim } = no.tarefa.periodo_efetivo;
  if (inicio && fim) return `${diaMes(inicio, fuso)} – ${diaMes(fim, fuso)}`;
  return diaMes((inicio ?? fim) as string, fuso);
}

function descendentes(nos: NoArvore[], nivel = 0): { no: NoArvore; nivel: number }[] {
  return nos.flatMap((no) => [{ no, nivel }, ...descendentes(no.filhos, nivel + 1)]);
}

export default function Area() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const router = useRouter();
  const online = useOnline();
  const prefs = usePreferencias();
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const arvore = useArvore(id);
  const { arquivar, desarquivar, editar } = useAcoesSetor();
  const conclusao = useConclusao();
  const { marcar, falha } = conclusao;
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);

  if (arvore.isPending || prefs.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!arvore.data || !prefs.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar a área.
        </Text>
      </View>
    );
  }

  const setor = todos.data?.dados.find((s) => s.id === id);
  const cor = corDoSetor(id);
  const fuso = prefs.data.dados.fuso;
  const nos = arvore.data.dados;

  const trocar = async () => {
    setErro(null);
    try {
      await (setor?.arquivado ? desarquivar(id) : arquivar(id));
    } catch {
      setErro("Não foi possível alterar a área. Tente de novo.");
    }
  };

  const concluir = (tf: Tarefa) => marcar(itemDe(tf, setor?.nome ?? "", setor?.cor), hojeNoFuso(fuso));

  const cartao = (raiz: NoArvore) => {
    const tf = raiz.tarefa;
    const todos = descendentes(raiz.filhos);
    const feitas = todos.filter(({ no }) => no.tarefa.estado !== "aberta").length;
    const partes = [tf.periodo_efetivo.inicio || tf.periodo_efetivo.fim ? periodo(raiz, fuso) : ""].filter(Boolean);
    const bandeira = tf.prioridade === "alta" || tf.prioridade === "urgente";
    return (
      <Animated.View
        key={tf.id}
        testID={`cartao-${tf.id}`}
        exiting={saidaEncolhe}
        layout={transicaoLista}
        style={[{ flexDirection: "row", backgroundColor: t.fundo, borderRadius: RAIO, overflow: "hidden", opacity: tf.estado === "aberta" ? 1 : 0.6 }, sombraCartao(t)]}
      >
        <View style={{ width: 5, backgroundColor: cor }} />
        <View testID="conteudo-cartao" style={{ flex: 1, gap: 4, paddingVertical: 8, paddingRight: 12, paddingLeft: raiz.filhos.length === 0 ? 4 : 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            {raiz.filhos.length === 0 && <CaixaConcluir tf={tf} cor={cor} online={online} concluindo={conclusao.concluindo(tf.id)} onPress={() => concluir(tf)} />}
            <Pressable accessibilityRole="link" onPress={() => router.push(`/tarefa/${tf.id}`)} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
              <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{tf.nome}</Text>
            </Pressable>
            {bandeira && <MaterialCommunityIcons accessibilityLabel={`Prioridade ${tf.prioridade}`} name="flag" size={18} color={COR_PRIORIDADE[tf.prioridade]} />}
          </View>
          {(partes.length > 0 || todos.length > 0) && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap", paddingLeft: raiz.filhos.length === 0 ? 12 : 0 }}>
              {todos.length > 0 && <Text accessibilityLabel={`${feitas} de ${todos.length} subtarefas`} style={{ color: t.texto2, fontSize: 12, paddingLeft: 2 }}>{`⊑ ${feitas}/${todos.length}`}</Text>}
              {partes.length > 0 && <Text style={{ color: t.texto2, fontSize: 12 }}>{partes.join(" · ")}</Text>}
            </View>
          )}
          {(raiz.filhos.length > 0 || tf.progresso > 0) && <BarraProgresso valor={tf.progresso} />}
          {todos.map(({ no, nivel }) => {
            const s = no.tarefa;
            const aberta = s.estado === "aberta";
            return (
              <View key={s.id} testID={`topico-${s.id}`} style={{ marginLeft: nivel * RECUO, flexDirection: "row", alignItems: "center", opacity: aberta ? 1 : 0.6 }}>
                <CaixaConcluir tf={s} cor={cor} online={online} concluindo={conclusao.concluindo(s.id)} onPress={() => concluir(s)} />
                <Pressable accessibilityRole="link" onPress={() => router.push(`/tarefa/${s.id}`)} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ color: t.texto, fontSize: 14 }}>{s.nome}</Text>
                </Pressable>
              </View>
            );
          })}
        </View>
      </Animated.View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <Tela testID="tela-area" estiloConteudo={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <Pressable accessibilityRole="link" accessibilityLabel="Voltar para Áreas" onPress={() => router.replace("/setores")} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <MaterialCommunityIcons name="arrow-left" size={22} color={t.texto} />
            <Text style={{ color: t.texto2, fontSize: 14 }}>Áreas</Text>
          </Pressable>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: cor }} />
            <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 28, fontWeight: "700", flex: 1 }}>
              {setor?.nome ?? "Área"}
            </Text>
          </View>
          {!!setor?.descricao && <Text style={{ color: t.texto2, fontSize: 14, marginTop: 6 }}>{setor.descricao}</Text>}
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
          <AvisoOffline />
          {(erro || falha) && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
              {erro ?? falha}
            </Text>
          )}
          {editando && setor && (
            <FormularioArea
              modo="editar"
              setor={setor}
              online={online}
              onEnviar={async (c) => {
                await editar(id, c);
                setEditando(false);
              }}
              onCancelar={() => setEditando(false)}
            />
          )}
          {nos.length === 0 && <Text style={{ color: t.texto2 }}>Nenhuma tarefa nesta área.</Text>}
          {nos.map(cartao)}
          {setor && (
            <View style={{ gap: 8, marginTop: 4 }}>
              <Button mode="contained-tonal" disabled={!online || editando} onPress={() => setEditando(true)}>
                Editar área
              </Button>
              <Button mode="contained-tonal" disabled={!online} onPress={() => void trocar()}>
                {setor.arquivado ? "Desarquivar área" : "Arquivar área"}
              </Button>
            </View>
          )}
        </View>
      </Tela>
      <DialogosConclusao c={conclusao} />
    </View>
  );
}
