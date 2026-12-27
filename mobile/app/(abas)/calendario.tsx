import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigation } from "expo-router";
import { ActivityIndicator, PanResponder, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { SlideInLeft, SlideInRight, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { deltaDoArraste, ehArrasteHorizontal } from "../../src/calendario/arraste";
import { DURACAO_TOQUE, REDUZIR } from "../../src/comum/movimento";
import { diasDoMes, formatarDiaLongo, hojeNoFuso } from "@dion/nucleo";
import { Cabecalho } from "../../src/comum/Cabecalho";
import { RESPIRO_TOPO } from "../../src/comum/Tela";
import { SafeAreaView } from "react-native-safe-area-context";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { DialogosConclusao } from "../../src/comum/DialogosConclusao";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { Secao } from "../../src/comum/Secao";
import { useMes } from "../../src/dados/calendario";
import type { Item } from "../../src/dados/emAberto";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useCorDoSetor, useTodosSetores } from "../../src/dados/setores";
import { useConclusao, useFilaPendente } from "../../src/dados/tarefas";
import { RAIO, sombraCartao, useTema } from "../../src/tema";

const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
const MAX_PONTOS = 3;
const CIRCULO = 44;
const VAO = 2;

type Periodo = { ano: number; mes: number };

const doisDigitos = (n: number) => String(n).padStart(2, "0");

function mesTitulo(ano: number, mes: number): string {
  const t = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(ano, mes - 1, 1)));
  return t.replace(" de ", " ").replace(/^./, (c) => c.toUpperCase());
}

export default function Calendario() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const prefs = usePreferencias();
  const fuso = prefs.data?.dados.fuso;
  const hoje = fuso ? hojeNoFuso(fuso) : null;
  const [navegado, setNavegado] = useState<Periodo | null>(null);
  const [escolhido, setEscolhido] = useState<string | null>(null);
  const periodo: Periodo | null = navegado ?? (hoje ? { ano: Number(hoje.slice(0, 4)), mes: Number(hoje.slice(5, 7)) } : null);
  const consulta = useMes(periodo);
  const setoresConsulta = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const online = useOnline();
  const pendentes = useFilaPendente();
  const conclusao = useConclusao();
  const { marcar, falha } = conclusao;

  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const direcao = useRef(0);
  const navegar = (delta: number) => {
    if (!periodo) return;
    direcao.current = delta;
    const d = new Date(Date.UTC(periodo.ano, periodo.mes - 1 + delta, 1));
    setNavegado({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
    setEscolhido(null);
  };

  const leitura = consulta.data;
  const prefixo = periodo ? `${periodo.ano}-${doisDigitos(periodo.mes)}` : "";
  const selecionado = escolhido ?? (hoje?.startsWith(prefixo) ? hoje : `${prefixo}-01`);
  const dias = consulta.isPlaceholderData ? [] : (leitura?.dados ?? []);
  const porDia = new Map(dias.map((d) => [d.data, d.itens]));
  const itensDoDia = porDia.get(selecionado) ?? [];
  const titulo = periodo ? mesTitulo(periodo.ano, periodo.mes) : "Calendário";
  const hora = (i: Item) => (i.dia_inteiro || !i.hora ? "" : i.hora);
  const erro = !leitura && (consulta.isError || prefs.isError);
  const carregando = !leitura && !erro;

  // Arraste para os lados troca o mês.
  const navegarRef = useRef(navegar);
  navegarRef.current = navegar;
  // O pager das abas também usa o arraste lateral: enquanto o dedo está na grade,
  // o gesto é do mês e o pager fica parado.
  const navegacao = useNavigation();
  const travarPager = (travar: boolean) => navegacao.setOptions({ swipeEnabled: !travar });
  const arraste = useMemo(
    () =>
      PanResponder.create({
        onPanResponderTerminationRequest: () => false,
        onMoveShouldSetPanResponder: (_e, g) => ehArrasteHorizontal(g.dx, g.dy),
        onPanResponderRelease: (_e, g) => {
          const d = deltaDoArraste(g.dx, g.dy);
          if (d !== 0) navegarRef.current(d);
        },
      }),
    [],
  );

  // Círculo do dia selecionado: um indicador só, que desliza até o novo dia.
  const [grade, setGrade] = useState({ largura: 0, cabecalho: 0 });
  const listaDias = periodo ? diasDoMes(periodo.ano, periodo.mes) : [];
  const indice = listaDias.findIndex((d) => d.data === selecionado);
  const celula = grade.largura / 7;
  const alvoX = indice < 0 ? 0 : (indice % 7) * celula + (celula - CIRCULO) / 2;
  const alvoY = indice < 0 ? 0 : grade.cabecalho + Math.floor(indice / 7) * (CIRCULO + VAO * 2) + VAO;
  const posX = useSharedValue(alvoX);
  const posY = useSharedValue(alvoY);
  const mesAnterior = useRef(prefixo);
  useEffect(() => {
    const mudouMes = mesAnterior.current !== prefixo;
    mesAnterior.current = prefixo;
    if (mudouMes) {
      posX.value = alvoX;
      posY.value = alvoY;
      return;
    }
    const c = { duration: DURACAO_TOQUE, reduceMotion: REDUZIR };
    posX.value = withTiming(alvoX, c);
    posY.value = withTiming(alvoY, c);
  }, [alvoX, alvoY, prefixo, posX, posY]);
  const estiloIndicador = useAnimatedStyle(() => ({ transform: [{ translateX: posX.value }, { translateY: posY.value }] }));
  const indicador = grade.largura > 0 && grade.cabecalho > 0 && indice >= 0;
  const entradaMes = direcao.current === 0 ? undefined : (direcao.current > 0 ? SlideInRight : SlideInLeft).duration(DURACAO_TOQUE).reduceMotion(REDUZIR);

  const seta = (rotulo: string, glifo: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: !periodo }}
      disabled={!periodo}
      onPress={() => navegar(delta)}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: t.texto, fontSize: 24, lineHeight: 28 }}>{glifo}</Text>
    </Pressable>
  );

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <ScrollView contentContainerStyle={{ paddingTop: RESPIRO_TOPO, paddingHorizontal: 16, paddingBottom: espacoAbas }}>
        <View style={{ marginHorizontal: -16 }}>
          <Cabecalho titulo="Calendário" subtitulo="toque num dia para ver as tarefas" />
        </View>
        <View
          {...arraste.panHandlers}
          onTouchStart={() => travarPager(true)}
          onTouchEnd={() => travarPager(false)}
          onTouchCancel={() => travarPager(false)}
          style={[{ backgroundColor: t.fundo, borderRadius: RAIO, padding: 8, marginBottom: 8, overflow: "hidden" }, sombraCartao(t)]}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {seta("Mês anterior", "‹", -1)}
          <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 17, fontWeight: "700" }}>
            {titulo}
          </Text>
          {seta("Próximo mês", "›", 1)}
        </View>
        {leitura?.desatualizado && <Text style={{ color: t.texto2, fontSize: 12, marginTop: 4, textAlign: "center" }}>Sem conexão: dados salvos</Text>}
        <AvisoOffline />
        {erro && (
          <Text accessibilityRole="alert" style={{ color: t.atrasada, paddingVertical: 12 }}>
            Não foi possível carregar o Calendário.
          </Text>
        )}
        {carregando && (
          <View accessibilityRole="progressbar" style={{ alignItems: "center", paddingVertical: 24, gap: 8 }}>
            <ActivityIndicator color={t.primaria} />
            <Text style={{ color: t.texto2 }}>Carregando…</Text>
          </View>
        )}
        {periodo && leitura && (
          <Animated.View
            key={prefixo}
            entering={entradaMes}
            accessibilityLabel={titulo}
            onLayout={(e) => {
              const largura = e.nativeEvent.layout.width;
              setGrade((g) => (g.largura === largura ? g : { ...g, largura }));
            }}
            style={{ flexDirection: "row", flexWrap: "wrap" }}
          >
            {indicador && (
              <Animated.View
                testID="indicador-dia"
                pointerEvents="none"
                style={[{ position: "absolute", left: 0, top: 0, width: CIRCULO, height: CIRCULO, borderRadius: CIRCULO / 2, backgroundColor: t.primariaTexto }, estiloIndicador]}
              />
            )}
            {INICIAIS.map((l, i) => (
              <View
                key={i}
                importantForAccessibility="no-hide-descendants"
                onLayout={i === 0 ? (e) => {
                  const cabecalho = e.nativeEvent.layout.height;
                  setGrade((g) => (g.cabecalho === cabecalho ? g : { ...g, cabecalho }));
                } : undefined}
                style={{ width: "14.2857%", alignItems: "center", paddingVertical: 4 }}
              >
                <Text style={{ color: t.texto2, fontSize: 11, fontWeight: "600" }}>{l}</Text>
              </View>
            ))}
            {listaDias.map(({ data, doMes }) => {
              const itens = porDia.get(data) ?? [];
              const cores = setoresConsulta.isPending ? [] : [...new Set(itens.map(corDe))];
              const ehHoje = data === hoje;
              const sel = data === selecionado;
              return (
                <View key={data} style={{ width: "14.2857%", padding: VAO, alignItems: "center" }}>
                  <Pressable
                    testID={ehHoje ? "hoje" : undefined}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatarDiaLongo(data)} de ${data.slice(0, 4)}`}
                    accessibilityState={{ selected: sel }}
                    onPress={() => setEscolhido(data)}
                    style={{
                      alignItems: "center", justifyContent: "center", width: CIRCULO, height: CIRCULO, borderRadius: CIRCULO / 2,
                      backgroundColor: sel && !indicador ? t.primariaTexto : "transparent",
                      borderWidth: ehHoje && !sel ? 1.5 : 0, borderColor: t.primaria,
                      opacity: doMes ? 1 : 0.4,
                    }}
                  >
                    <Text style={{ color: sel ? t.sobrePrimaria : t.texto, fontSize: 14, fontWeight: ehHoje ? "700" : "400" }}>{Number(data.slice(8))}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, height: 8, marginTop: 2 }}>
                      {cores.slice(0, MAX_PONTOS).map((c) => (
                        <View key={c} testID="ponto" style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c }} />
                      ))}
                      {cores.length > MAX_PONTOS && <Text importantForAccessibility="no" style={{ color: sel ? t.sobrePrimaria : t.texto2, fontSize: 9, lineHeight: 9 }}>+</Text>}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </Animated.View>
        )}
        </View>
        {falha && (
          <Text accessibilityRole="alert" style={{ color: t.atrasada, marginVertical: 6 }}>
            {falha}
          </Text>
        )}
        {leitura && <Secao titulo={formatarDiaLongo(selecionado)} contagem={itensDoDia.length} />}
        {itensDoDia.map((i) => (
          <LinhaItem
            key={i.tarefa_id}
            item={i}
            cor={corDe(i)}
            meta={[hora(i), i.caminho[i.caminho.length - 1]].filter(Boolean).join(" · ")}
            pendente={pendentes.has(`${i.tarefa_id}|${selecionado}`)}
            offline={!online}
            concluindo={conclusao.concluindo(i.tarefa_id)}
            onMarcar={() => marcar(i, selecionado)}
          />
        ))}
      </ScrollView>
      <DialogosConclusao c={conclusao} />
    </SafeAreaView>
  );
}
