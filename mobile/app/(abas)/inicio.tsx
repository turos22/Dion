import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { COR_SECAO, dataLonga, diasEntre, textoVenceu } from "@dion/nucleo";
import { Codigo } from "../../src/comum/Codigo";
import { agrupar, resumo, saudacao } from "../../src/inicio/inicio";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { PainelFila } from "../../src/comum/PainelFila";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { Secao } from "../../src/comum/Secao";
import { useDion } from "../../src/contexto";
import { useEmAberto, type Item } from "../../src/dados/emAberto";
import { diaDoPrazo, useHoje } from "../../src/dados/hoje";
import { useOnline } from "../../src/dados/leitura";
import { useEu, usePreferencias } from "../../src/dados/preferencias";
import { useCorDoSetor } from "../../src/dados/setores";
import { useConclusao, useCriacoesPendentes, useFilaPendente } from "../../src/dados/tarefas";
import { RAIO, useTema } from "../../src/tema";

type Marcacao = { item: Item; atrasada: boolean };

function CabecalhoArea({ nome, prefixo, cor }: { nome: string; prefixo: string; cor: string }) {
  const t = useTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginBottom: 2 }}>
      <Codigo codigo={prefixo} cor={cor} />
      <Text style={{ color: t.texto2, fontSize: 12, fontWeight: "600" }}>{nome}</Text>
    </View>
  );
}

export default function Inicio() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { queryClient } = useDion();
  const hoje = useHoje();
  const prefs = usePreferencias();
  const eu = useEu().data;
  const emAberto = useEmAberto();
  const corDoSetor = useCorDoSetor();
  const online = useOnline();
  const pendentes = useFilaPendente();
  const criacoes = useCriacoesPendentes();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [aberto, setAberto] = useState(false);
  const [aConfirmar, setAConfirmar] = useState<Marcacao | null>(null);
  const [atualizando, setAtualizando] = useState(false);

  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const atualizar = async () => {
    setAtualizando(true);
    await queryClient.refetchQueries({ queryKey: ["hoje"] }).catch(() => undefined);
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ["em-aberto"] }),
      queryClient.refetchQueries({ queryKey: ["preferencias"] }),
      queryClient.refetchQueries({ queryKey: ["setores"] }),
    ]).catch(() => undefined);
    setAtualizando(false);
  };

  const leitura = hoje.data;
  if (hoje.isPending || (prefs.isPending && !hoje.isError)) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!leitura || !prefs.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar o Início.
        </Text>
      </View>
    );
  }

  const dados = leitura.dados;
  const fuso = prefs.data.dados.fuso;
  const abertos = emAberto.data?.dados ?? [];
  const hora = (i: Item) => (i.dia_inteiro || !i.hora ? "" : i.hora);
  const pai = (i: Item) => i.caminho[i.caminho.length - 1];
  const abrir = (i: Item) => () => router.push(`/tarefa/${i.tarefa_id}`);
  const recorrente = (m: Marcacao) => !m.atrasada && m.item.ocorrencia != null;
  const confirmarMarcacao = () => {
    const m = aConfirmar;
    setAConfirmar(null);
    if (m) void marcar(m.item, dados.data, m.atrasada);
  };
  const pendenteOc = (i: Item) => pendentes.has(`${i.tarefa_id}|${dados.data}`);

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <ScrollView
        testID="inicio-rolagem"
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => void atualizar()} />}
        contentContainerStyle={{ paddingBottom: espacoAbas }}
      >
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            {saudacao(fuso, eu?.nome)}
          </Text>
          <Text style={{ color: t.textoTopo, fontSize: 14, marginTop: 2 }}>{resumo(dados.do_dia.length, dados.atrasadas.length)}</Text>
          <Text style={{ color: t.textoTopo2, fontSize: 12, marginTop: 2 }}>{dataLonga(dados.data)}</Text>
          {leitura.desatualizado && leitura.gravadoEm != null && (
            <Text style={{ color: t.textoTopo2, fontSize: 12, marginTop: 8 }}>
              Dados salvos às {new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(leitura.gravadoEm)}
            </Text>
          )}
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
          <AvisoOffline />
          <PainelFila />
          {falha && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada, marginBottom: 6 }}>
              {falha}
            </Text>
          )}
          {dados.atrasadas.length > 0 && (
            <>
              <Secao titulo="Atrasadas" contagem={dados.atrasadas.length} variante="atrasada" cor={COR_SECAO.atrasadas} />
              {agrupar(dados.atrasadas).map((g) => (
                <View key={g.id} testID={`grupo-Atrasadas-${g.id}`}>
                  <CabecalhoArea nome={g.nome} prefixo={g.prefixo} cor={corDe(g.itens[0]!)} />
                  <View style={{ backgroundColor: t.fundoAtrasada, borderColor: t.bordaAtrasada, borderWidth: 1, borderRadius: RAIO, paddingHorizontal: 10 }}>
                    {g.itens.map((i) => {
                      const prazo = diaDoPrazo(fuso, i);
                      const meta = prazo ? textoVenceu(diasEntre(prazo, dados.data)) : "atrasada";
                      return (
                        <LinhaItem key={i.tarefa_id} item={i} cor={corDe(i)} atrasada meta={meta} pendente={false} offline={!online} onAbrir={abrir(i)} onMarcar={() => setAConfirmar({ item: i, atrasada: true })} />
                      );
                    })}
                  </View>
                </View>
              ))}
            </>
          )}
          {criacoes.length > 0 && (
            <>
              <Secao titulo="Pendentes de envio" contagem={criacoes.length} />
              {criacoes.map((c) => (
                <View key={c.id} style={{ paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.divisoria }}>
                  <Text style={{ color: t.texto, fontSize: 14 }}>{(c.corpo as { nome: string }).nome}</Text>
                  <Text style={{ color: t.texto2, fontSize: 11, fontStyle: "italic", marginTop: 3 }}>pendente de envio</Text>
                </View>
              ))}
            </>
          )}
          <Secao titulo="Para hoje" contagem={dados.do_dia.length} cor={COR_SECAO.hoje} />
          {agrupar(dados.do_dia).map((g) => (
            <View key={g.id} testID={`grupo-Para hoje-${g.id}`}>
              <CabecalhoArea nome={g.nome} prefixo={g.prefixo} cor={corDe(g.itens[0]!)} />
              {g.itens.map((i) => (
                <LinhaItem
                  key={i.tarefa_id}
                  item={i}
                  cor={corDe(i)}
                  meta={[hora(i), pai(i)].filter(Boolean).join(" · ")}
                  pendente={pendenteOc(i)}
                  offline={!online}
                  onAbrir={abrir(i)}
                  onMarcar={() => setAConfirmar({ item: i, atrasada: false })}
                />
              ))}
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: aberto }}
            onPress={() => setAberto((a) => !a)}
            style={{ marginTop: 16, paddingVertical: 10, borderRadius: RAIO, backgroundColor: t.superficieSuave, alignItems: "center" }}
          >
            <Text style={{ color: COR_SECAO.emAberto, fontWeight: "600" }}>{`Em aberto (${abertos.length})`}</Text>
          </Pressable>
          {aberto &&
            abertos.map((i) => (
              <LinhaItem key={i.tarefa_id} item={i} cor={corDe(i)} meta={pai(i) ?? ""} pendente={pendenteOc(i)} offline={!online} onAbrir={abrir(i)} onMarcar={() => setAConfirmar({ item: i, atrasada: false })} />
            ))}
        </View>
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nova tarefa"
        onPress={() => router.push("/tarefa/nova")}
        style={{ position: "absolute", right: 20, bottom: 20, width: 56, height: 56, borderRadius: 28, backgroundColor: t.primaria, alignItems: "center", justifyContent: "center", elevation: 4 }}
      >
        <Text style={{ color: "#FFFFFF", fontSize: 28, lineHeight: 30 }}>+</Text>
      </Pressable>
      {aConfirmar && (
        <Confirmacao
          titulo={recorrente(aConfirmar) ? `Marcar ${aConfirmar.item.codigo} como feita?` : `Concluir ${aConfirmar.item.codigo}?`}
          itens={[aConfirmar.item.nome]}
          onConfirmar={confirmarMarcacao}
          onCancelar={() => setAConfirmar(null)}
        />
      )}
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
