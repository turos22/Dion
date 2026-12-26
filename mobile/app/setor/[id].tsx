import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button, Card } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { diaMes, hojeNoFuso } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { BarraProgresso } from "../../src/comum/BarraProgresso";
import { Codigo } from "../../src/comum/Codigo";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { FormularioArea } from "../../src/comum/FormularioArea";
import { Tela } from "../../src/comum/Tela";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useAcoesSetor, useArvore, useCorDoSetor, useTodosSetores, type NoArvore } from "../../src/dados/setores";
import { useConclusao } from "../../src/dados/tarefas";
import type { Item } from "../../src/dados/emAberto";
import { useTema } from "../../src/tema";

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

function CaixaConcluir({ tf, cor, online, onPress }: { tf: Tarefa; cor: string; online: boolean; onPress: () => void }) {
  const aberta = tf.estado === "aberta";
  const bloqueado = !aberta || !online;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Concluir ${tf.nome}`}
      accessibilityHint={!online && aberta ? "Indisponível sem conexão" : undefined}
      accessibilityState={{ disabled: bloqueado }}
      disabled={bloqueado}
      onPress={onPress}
      hitSlop={10}
      style={{ width: 18, height: 18, borderWidth: 2, borderColor: cor, borderRadius: 5, alignItems: "center", justifyContent: "center", opacity: bloqueado && aberta ? 0.5 : 1 }}
    >
      {!aberta && <Text style={{ color: cor, fontSize: 11, lineHeight: 13 }}>✓</Text>}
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
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const online = useOnline();
  const prefs = usePreferencias();
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const arvore = useArvore(id);
  const { arquivar, desarquivar, editar } = useAcoesSetor();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [aConcluir, setAConcluir] = useState<Tarefa | null>(null);

  if (arvore.isPending || prefs.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!arvore.data || !prefs.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", padding: 24 }}>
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

  const concluir = () => {
    const tf = aConcluir;
    setAConcluir(null);
    if (tf) void marcar(itemDe(tf, setor?.nome ?? "", setor?.cor), hojeNoFuso(fuso));
  };

  const cartao = (raiz: NoArvore) => {
    const tf = raiz.tarefa;
    const partes = [
      tf.periodo_efetivo.inicio || tf.periodo_efetivo.fim ? periodo(raiz, fuso) : "",
      raiz.filhos.length > 0 ? `${raiz.filhos.length} ${raiz.filhos.length === 1 ? "subtarefa" : "subtarefas"}` : "",
    ].filter(Boolean);
    return (
      <Card key={tf.id} testID={`cartao-${tf.id}`} mode="outlined" style={{ borderColor: cor, borderWidth: 2, opacity: tf.estado === "aberta" ? 1 : 0.6 }}>
        <Card.Content style={{ gap: 6, paddingVertical: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {raiz.filhos.length === 0 && <CaixaConcluir tf={tf} cor={cor} online={online} onPress={() => setAConcluir(tf)} />}
            <Pressable accessibilityRole="link" onPress={() => router.push(`/tarefa/${tf.id}`)} style={{ flex: 1 }}>
              <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{tf.nome}</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <Codigo codigo={tf.codigo} cor={cor} />
            {partes.length > 0 && <Text style={{ color: t.texto2, fontSize: 11 }}>{partes.join(" · ")}</Text>}
          </View>
          {(raiz.filhos.length > 0 || tf.progresso > 0) && <BarraProgresso valor={tf.progresso} />}
          {descendentes(raiz.filhos).map(({ no, nivel }) => {
            const s = no.tarefa;
            const aberta = s.estado === "aberta";
            return (
              <View key={s.id} testID={`topico-${s.id}`} style={{ marginLeft: nivel * RECUO, flexDirection: "row", alignItems: "center", gap: 8, opacity: aberta ? 1 : 0.6 }}>
                <Text style={{ color: t.texto2, fontSize: 16 }}>•</Text>
                <CaixaConcluir tf={s} cor={cor} online={online} onPress={() => setAConcluir(s)} />
                <Pressable accessibilityRole="link" onPress={() => router.push(`/tarefa/${s.id}`)} style={{ flex: 1 }}>
                  <Text style={{ color: t.texto, fontSize: 14 }}>{s.nome}</Text>
                </Pressable>
                <Codigo codigo={s.codigo} cor={cor} />
              </View>
            );
          })}
        </Card.Content>
      </Card>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <Tela testID="tela-area" bordas={[]} estiloConteudo={{ paddingBottom: 32, backgroundColor: t.fundo }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            {setor?.nome ?? "Área"}
          </Text>
          <Pressable accessibilityRole="link" accessibilityLabel="Voltar para Áreas" onPress={() => router.replace("/setores")} hitSlop={8}>
            <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{`Áreas${setor ? ` › ${setor.prefixo}` : ""}`}</Text>
          </Pressable>
          {!!setor?.descricao && <Text style={{ color: t.textoTopo, fontSize: 13, marginTop: 6 }}>{setor.descricao}</Text>}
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
      {aConcluir && <Confirmacao titulo={`Concluir ${aConcluir.codigo}?`} itens={[aConcluir.nome]} onConfirmar={concluir} onCancelar={() => setAConcluir(null)} />}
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
