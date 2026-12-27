import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { COR_SECAO, dataLonga, diasEntre, textoVenceu } from "@dion/nucleo";
import { Cabecalho } from "../../src/comum/Cabecalho";
import { RESPIRO_TOPO } from "../../src/comum/Tela";
import { SafeAreaView } from "react-native-safe-area-context";
import { Fab } from "../../src/comum/Fab";
import { agrupar, resumo, saudacao } from "../../src/inicio/inicio";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { PainelFila } from "../../src/comum/PainelFila";
import { DialogosConclusao } from "../../src/comum/DialogosConclusao";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { Secao } from "../../src/comum/Secao";
import Animated from "react-native-reanimated";
import { saidaEncolhe, transicaoLista } from "../../src/comum/movimento";
import { useCascata } from "../../src/comum/Cascata";
import { useDion } from "../../src/contexto";
import type { Item } from "../../src/dados/emAberto";
import { diaDoPrazo, useHoje } from "../../src/dados/hoje";
import { useOnline } from "../../src/dados/leitura";
import { useEu, usePreferencias } from "../../src/dados/preferencias";
import { completaODia, separarPorHoje, useAcoesRotina, useRotinas } from "../../src/dados/rotinas";
import { useCorDoSetor } from "../../src/dados/setores";
import { CartaoSugestoes } from "../../src/inicio/CartaoSugestoes";
import { useDispensarRecomendacao, useRecomendacoes } from "../../src/dados/recomendacoes";
import { CartaoRotina } from "../../src/rotinas/CartaoRotina";
import { useComemoracao } from "../../src/rotinas/Confete";
import { useConclusao, useCriacoesPendentes, useFilaPendente } from "../../src/dados/tarefas";
import { RAIO, sombraCartao, useTema } from "../../src/tema";


function CabecalhoArea({ nome, cor }: { nome: string; cor: string }) {
  const t = useTema();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, marginBottom: 2 }}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: cor }} />
      <Text style={{ color: t.texto2, fontSize: 12, fontWeight: "600" }}>{nome}</Text>
    </View>
  );
}

export default function Inicio() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const router = useRouter();
  const { queryClient } = useDion();
  const hoje = useHoje();
  const prefs = usePreferencias();
  const eu = useEu().data;
  const corDoSetor = useCorDoSetor();
  const online = useOnline();
  const pendentes = useFilaPendente();
  const criacoes = useCriacoesPendentes();
  const conclusao = useConclusao();
  const { marcar, falha } = conclusao;
  const [atualizando, setAtualizando] = useState(false);
  const rotinas = useRotinas();
  const { alternar } = useAcoesRotina();
  const [falhaRotina, setFalhaRotina] = useState<string | null>(null);
  const { comemorar, confete } = useComemoracao();
  const cascata = useCascata(!!hoje.data && !!prefs.data);
  const sugestoes = useRecomendacoes(prefs.data?.dados.fuso);
  const dispensar = useDispensarRecomendacao();

  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const atualizar = async () => {
    setAtualizando(true);
    await queryClient.refetchQueries({ queryKey: ["hoje"] }).catch(() => undefined);
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ["preferencias"] }),
      queryClient.refetchQueries({ queryKey: ["recomendacoes"] }),
      queryClient.refetchQueries({ queryKey: ["setores"] }),
    ]).catch(() => undefined);
    setAtualizando(false);
  };

  const leitura = hoje.data;
  if (hoje.isPending || (prefs.isPending && !hoje.isError)) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!leitura || !prefs.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar o Início.
        </Text>
      </View>
    );
  }

  const dados = leitura.dados;
  const fuso = prefs.data.dados.fuso;
  const hora = (i: Item) => (i.dia_inteiro || !i.hora ? "" : i.hora);
  const pai = (i: Item) => i.caminho[i.caminho.length - 1];
  const abrir = (i: Item) => () => router.push(`/tarefa/${i.tarefa_id}`);
  const pendenteOc = (i: Item) => pendentes.has(`${i.tarefa_id}|${dados.data}`);
  let ordem = 0;
  const entrada = () => cascata(ordem++);
  const rotinasAFazer = separarPorHoje(rotinas.data?.dados ?? []).hoje.filter((r) => !r.feita_hoje);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <ScrollView
        testID="inicio-rolagem"
        refreshControl={<RefreshControl refreshing={atualizando} onRefresh={() => void atualizar()} />}
        contentContainerStyle={{ paddingTop: RESPIRO_TOPO, paddingBottom: espacoAbas }}
      >
        <Cabecalho titulo={saudacao(fuso, eu?.nome)} subtitulo={resumo(dados.do_dia.length, dados.atrasadas.length)}>
          <Text style={{ color: t.texto2, fontSize: 13, marginTop: 2 }}>{dataLonga(dados.data)}</Text>
          {leitura.desatualizado && leitura.gravadoEm != null && (
            <Text style={{ color: t.texto2, fontSize: 12, marginTop: 8 }}>
              Dados salvos às {new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, hour: "2-digit", minute: "2-digit" }).format(leitura.gravadoEm)}
            </Text>
          )}
        </Cabecalho>
        <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          <AvisoOffline />
          <PainelFila />
          {falha && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada, marginBottom: 6 }}>
              {falha}
            </Text>
          )}
          <CartaoSugestoes
            itens={sugestoes.data?.dados.data === dados.data ? sugestoes.data.dados.itens : []}
            onAbrir={(id) => router.push(`/tarefa/${id}`)}
            onDispensar={(id) => void dispensar(id).catch(() => undefined)}
          />
          {dados.atrasadas.length > 0 && (
            <Secao titulo="Atrasadas" contagem={dados.atrasadas.length} variante="atrasada" cor={COR_SECAO.atrasadas}>
              {agrupar(dados.atrasadas).map((g) => (
                <Animated.View key={g.id} testID={`grupo-Atrasadas-${g.id}`} entering={entrada()} exiting={saidaEncolhe} layout={transicaoLista}>
                  <CabecalhoArea nome={g.nome} cor={corDe(g.itens[0]!)} />
                  {g.itens.map((i) => {
                    const prazo = diaDoPrazo(fuso, i);
                    const meta = prazo ? textoVenceu(diasEntre(prazo, dados.data)) : "atrasada";
                    return (
                      <LinhaItem key={i.tarefa_id} item={i} cor={corDe(i)} atrasada meta={meta} pendente={false} offline={!online} concluindo={conclusao.concluindo(i.tarefa_id)} onAbrir={abrir(i)} onMarcar={() => marcar(i, dados.data, true)} />
                    );
                  })}
                </Animated.View>
              ))}
            </Secao>
          )}
          {criacoes.length > 0 && (
            <>
              <Secao titulo="Pendentes de envio" contagem={criacoes.length} />
              {criacoes.map((c) => (
                <View key={c.id} style={[{ padding: 12, marginVertical: 4, borderRadius: RAIO, backgroundColor: t.fundo }, sombraCartao(t)]}>
                  <Text style={{ color: t.texto, fontSize: 14 }}>{(c.corpo as { nome: string }).nome}</Text>
                  <Text style={{ color: t.texto2, fontSize: 11, fontStyle: "italic", marginTop: 3 }}>pendente de envio</Text>
                </View>
              ))}
            </>
          )}
          {falhaRotina && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada, marginBottom: 6 }}>
              {falhaRotina}
            </Text>
          )}
          {rotinasAFazer.length > 0 && (
            <Secao titulo="Rotinas" contagem={rotinasAFazer.length} inicialAberta={false}>
              <View style={{ gap: 8, marginTop: 4 }}>
                {rotinasAFazer.map((r) => (
                  <Animated.View key={r.id} entering={entrada()}>
                  <CartaoRotina
                    rotina={r}
                    podeMarcar
                    onAbrir={() => router.push(`/rotina/${r.id}`)}
                    onAlternar={() => {
                      setFalhaRotina(null);
                      if (completaODia(rotinas.data?.dados ?? [], r)) comemorar();
                      void alternar(r, dados.data).catch(() => setFalhaRotina("Não foi possível marcar. Tente de novo."));
                    }}
                  />
                  </Animated.View>
                ))}
              </View>
            </Secao>
          )}
          <Secao titulo="Hoje" contagem={dados.do_dia.length} cor={COR_SECAO.hoje}>
            {agrupar(dados.do_dia).map((g) => (
              <Animated.View key={g.id} testID={`grupo-Hoje-${g.id}`} entering={entrada()} exiting={saidaEncolhe} layout={transicaoLista}>
                <CabecalhoArea nome={g.nome} cor={corDe(g.itens[0]!)} />
                {g.itens.map((i) => (
                  <LinhaItem
                    key={i.tarefa_id}
                    item={i}
                    cor={corDe(i)}
                    meta={[hora(i), pai(i)].filter(Boolean).join(" · ")}
                    pendente={pendenteOc(i)}
                    offline={!online}
                    onAbrir={abrir(i)}
                    concluindo={conclusao.concluindo(i.tarefa_id)}
                    onMarcar={() => marcar(i, dados.data)}
                  />
                ))}
              </Animated.View>
            ))}
          </Secao>
        </View>
      </ScrollView>
      <Fab rotulo="Nova tarefa" onPress={() => router.push("/tarefa/nova")} />
      <DialogosConclusao c={conclusao} />
      {confete}
    </SafeAreaView>
  );
}
