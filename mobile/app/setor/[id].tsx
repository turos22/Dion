import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { diaMes } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { BarraProgresso } from "../../src/comum/BarraProgresso";
import { Codigo } from "../../src/comum/Codigo";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useAcoesSetor, useArvore, useCorDoSetor, useTodosSetores, type NoArvore } from "../../src/dados/setores";
import { RAIO, useTema } from "../../src/tema";

const NIVEIS_ABERTOS = 2;
const RECUO = 16;

function periodo(no: NoArvore, fuso: string): string {
  const { inicio, fim } = no.tarefa.periodo_efetivo;
  if (inicio && fim) return `${diaMes(inicio, fuso)} – ${diaMes(fim, fuso)}`;
  return diaMes((inicio ?? fim) as string, fuso);
}

function recolhidosIniciais(nos: NoArvore[]): Set<string> {
  const s = new Set<string>();
  const ir = (n: NoArvore, nivel: number) => {
    if (nivel > NIVEIS_ABERTOS) s.add(n.tarefa.id);
    n.filhos.forEach((f) => ir(f, nivel + 1));
  };
  nos.forEach((n) => ir(n, 1));
  return s;
}

function achatar(nos: NoArvore[], fechados: Set<string>, nivel = 1): { no: NoArvore; nivel: number }[] {
  return nos.flatMap((no) => [{ no, nivel }, ...(fechados.has(no.tarefa.id) ? [] : achatar(no.filhos, fechados, nivel + 1))]);
}

export default function Setor() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const online = useOnline();
  const prefs = usePreferencias();
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const arvore = useArvore(id);
  const { arquivar, desarquivar } = useAcoesSetor();
  const [alternados, setAlternados] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);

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
          Não foi possível carregar o setor.
        </Text>
      </View>
    );
  }

  const setor = todos.data?.dados.find((s) => s.id === id);
  const cor = corDoSetor(id);
  const fuso = prefs.data.dados.fuso;
  const nos = arvore.data.dados;
  const fechados = recolhidosIniciais(nos);
  alternados.forEach((a) => (fechados.has(a) ? fechados.delete(a) : fechados.add(a)));
  const alternar = (tid: string) =>
    setAlternados((a) => {
      const n = new Set(a);
      if (!n.delete(tid)) n.add(tid);
      return n;
    });

  const trocar = async () => {
    setErro(null);
    try {
      await (setor?.arquivado ? desarquivar(id) : arquivar(id));
    } catch {
      setErro("Não foi possível alterar o setor. Tente de novo.");
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            {setor?.nome ?? "Setor"}
          </Text>
          <Pressable accessibilityRole="link" accessibilityLabel="Voltar para Setores" onPress={() => router.replace("/setores" as never)} hitSlop={8}>
            <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{`Setores${setor ? ` › ${setor.prefixo}` : ""}`}</Text>
          </Pressable>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <AvisoOffline />
          {erro && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada, marginBottom: 6 }}>
              {erro}
            </Text>
          )}
          {nos.length === 0 && <Text style={{ color: t.texto2 }}>Nenhuma tarefa neste setor.</Text>}
          {achatar(nos, fechados).map(({ no, nivel }) => {
            const tf = no.tarefa;
            const temFilhos = no.filhos.length > 0;
            const aberto = temFilhos && !fechados.has(tf.id);
            const partes = [
              tf.periodo_efetivo.inicio || tf.periodo_efetivo.fim ? periodo(no, fuso) : "",
              temFilhos ? `${no.filhos.length} ${no.filhos.length === 1 ? "subtarefa" : "subtarefas"}` : "",
            ].filter(Boolean);
            return (
              <View
                key={tf.id}
                testID={`no-${tf.id}`}
                style={{ marginLeft: (nivel - 1) * RECUO, flexDirection: "row", alignItems: "flex-start", gap: 6, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: t.divisoria, opacity: tf.estado === "aberta" ? 1 : 0.6 }}
              >
                {temFilhos ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${aberto ? "Recolher" : "Expandir"} ${tf.nome}`}
                    accessibilityState={{ expanded: aberto }}
                    onPress={() => alternar(tf.id)}
                    hitSlop={8}
                    style={{ width: 20, alignItems: "center" }}
                  >
                    <Text style={{ color: t.texto2, fontSize: 14 }}>{aberto ? "▾" : "▸"}</Text>
                  </Pressable>
                ) : (
                  <View style={{ width: 20 }} />
                )}
                <View style={{ flex: 1 }}>
                  <Pressable accessibilityRole="link" onPress={() => router.push(`/tarefa/${tf.id}` as never)}>
                    <Text style={{ color: t.texto, fontSize: 14 }}>{tf.nome}</Text>
                  </Pressable>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
                    <Codigo codigo={tf.codigo} cor={cor} />
                    {partes.length > 0 && <Text style={{ color: t.texto2, fontSize: 11 }}>{partes.join(" · ")}</Text>}
                  </View>
                  {(temFilhos || tf.progresso > 0) && <BarraProgresso valor={tf.progresso} />}
                </View>
              </View>
            );
          })}
          {setor && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={setor.arquivado ? "Desarquivar setor" : "Arquivar setor"}
              accessibilityHint={online ? undefined : "Indisponível sem conexão"}
              accessibilityState={{ disabled: !online }}
              disabled={!online}
              onPress={() => void trocar()}
              style={{ marginTop: 16, paddingVertical: 10, borderRadius: RAIO, backgroundColor: t.superficieSuave, alignItems: "center", opacity: online ? 1 : 0.5 }}
            >
              <Text style={{ color: t.texto, fontWeight: "600" }}>{setor.arquivado ? "Desarquivar setor" : "Arquivar setor"}</Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
