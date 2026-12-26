import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { diasDoMes, formatarDiaLongo, hojeNoFuso } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { Secao } from "../../src/comum/Secao";
import { useMes } from "../../src/dados/calendario";
import type { Item } from "../../src/dados/emAberto";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useCorDoSetor, useTodosSetores } from "../../src/dados/setores";
import { useConclusao, useFilaPendente } from "../../src/dados/tarefas";
import { RAIO, useTema } from "../../src/tema";

const INICIAIS = ["S", "T", "Q", "Q", "S", "S", "D"];
const MAX_PONTOS = 3;

type Periodo = { ano: number; mes: number };

const doisDigitos = (n: number) => String(n).padStart(2, "0");

function mesTitulo(ano: number, mes: number): string {
  const t = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(ano, mes - 1, 1)));
  return t.replace(" de ", " ").replace(/^./, (c) => c.toUpperCase());
}

export default function Calendario() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const insets = useSafeAreaInsets();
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
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();

  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const navegar = (delta: number) => {
    if (!periodo) return;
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

  const seta = (rotulo: string, glifo: string, delta: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: !periodo }}
      disabled={!periodo}
      onPress={() => navegar(delta)}
      hitSlop={8}
      style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" }}
    >
      <Text style={{ color: t.textoTopo, fontSize: 22, lineHeight: 26 }}>{glifo}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          {seta("Mês anterior", "‹", -1)}
          <View style={{ alignItems: "center" }}>
            <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
              {titulo}
            </Text>
            <Text style={{ color: t.textoTopo2, fontSize: 12 }}>toque num dia para ver as tarefas</Text>
          </View>
          {seta("Próximo mês", "›", 1)}
        </View>
        {leitura?.desatualizado && <Text style={{ color: t.textoTopo2, fontSize: 12, marginTop: 8, textAlign: "center" }}>Sem conexão: dados salvos</Text>}
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: espacoAbas }}>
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
          <View accessibilityLabel={titulo} style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {INICIAIS.map((l, i) => (
              <View key={i} importantForAccessibility="no-hide-descendants" style={{ width: "14.2857%", alignItems: "center", paddingVertical: 4 }}>
                <Text style={{ color: t.texto2, fontSize: 11, fontWeight: "600" }}>{l}</Text>
              </View>
            ))}
            {diasDoMes(periodo.ano, periodo.mes).map(({ data, doMes }) => {
              const itens = porDia.get(data) ?? [];
              const cores = setoresConsulta.isPending ? [] : [...new Set(itens.map(corDe))];
              const ehHoje = data === hoje;
              const sel = data === selecionado;
              return (
                <View key={data} style={{ width: "14.2857%", padding: 2 }}>
                  <Pressable
                    testID={ehHoje ? "hoje" : undefined}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatarDiaLongo(data)} de ${data.slice(0, 4)}`}
                    accessibilityState={{ selected: sel }}
                    onPress={() => setEscolhido(data)}
                    style={{
                      alignItems: "center", justifyContent: "center", height: 46, borderRadius: RAIO,
                      backgroundColor: sel ? t.primaria : "transparent",
                      borderWidth: ehHoje && !sel ? 1.5 : 0, borderColor: t.primaria,
                      opacity: doMes ? 1 : 0.4,
                    }}
                  >
                    <Text style={{ color: sel ? t.textoTopo : t.texto, fontSize: 14, fontWeight: ehHoje ? "700" : "400" }}>{Number(data.slice(8))}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, height: 8, marginTop: 2 }}>
                      {cores.slice(0, MAX_PONTOS).map((c) => (
                        <View key={c} testID="ponto" style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: c }} />
                      ))}
                      {cores.length > MAX_PONTOS && <Text importantForAccessibility="no" style={{ color: sel ? t.textoTopo : t.texto2, fontSize: 9, lineHeight: 9 }}>+</Text>}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}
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
            onMarcar={() => void marcar(i, selecionado)}
          />
        ))}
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
