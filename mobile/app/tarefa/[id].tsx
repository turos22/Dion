import { useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button } from "react-native-paper";
import { Tela } from "../../src/comum/Tela";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useNavigation, usePreventRemove, useRouter } from "expo-router";
import { diaMes, diferenca, type Formulario } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { BarraProgresso } from "../../src/comum/BarraProgresso";
import { Codigo } from "../../src/comum/Codigo";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useCorDoSetor, useTodosSetores } from "../../src/dados/setores";
import {
  afetadasDoConflito, mensagemErroTarefa, useAcoesTarefa, useCategorias, useEdicaoTarefa, useOrigens, useTarefa,
  type EdicaoTarefa, type Tarefa as TipoTarefa,
} from "../../src/dados/tarefas";
import { deTarefa, textoJanela, textoRecorrencia } from "../../src/tarefa/campos";
import { Formulario as FormularioTarefa } from "../../src/tarefa/Formulario";
import { useTema } from "../../src/tema";

const EDITE_NO_PC = "Edite no computador";

type Pedido = { tipo: "conflito"; corpo: EdicaoTarefa; itens: string[] } | { tipo: "concluir"; quantidade: number } | { tipo: "excluir" } | { tipo: "pendente"; acao: () => void };

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  const t = useTema();
  return (
    <View style={{ gap: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: t.divisoria }}>
      <Text accessibilityRole="header" style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.7, color: t.texto2 }}>
        {titulo}
      </Text>
      {children}
    </View>
  );
}

function SomenteLeitura({ texto }: { texto: string }) {
  const t = useTema();
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: t.texto }}>{texto}</Text>
      <Text style={{ color: t.texto2, fontSize: 12 }}>{EDITE_NO_PC}</Text>
    </View>
  );
}

function Detalhe({ tarefa, fuso }: { tarefa: TipoTarefa; fuso: string }) {
  const t = useTema();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const online = useOnline();
  const corDoSetor = useCorDoSetor();
  const setor = useTodosSetores().data?.dados.find((s) => s.id === tarefa.setor_id);
  const pai = useTarefa(tarefa.pai_id ?? undefined).data?.dados;
  const categorias = useCategorias().data?.dados ?? [];
  const origens = useOrigens().data?.dados ?? [];
  const { editar, cancelar, reabrir, excluir } = useEdicaoTarefa();
  const { concluir } = useAcoesTarefa();
  const [original] = useState(() => deTarefa(tarefa, fuso));
  const [erro, setErro] = useState<string | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const editavel = online && !ocupado;
  // null = campo inválido no formulário, que também conta como alteração.
  const [atual, setAtual] = useState<Formulario | null>(original);
  const [saindo, setSaindo] = useState<{ continuar: () => void } | null>(null);
  const [descartado, setDescartado] = useState(false);
  // Ref: a ação que continua logo após "Descartar" roda antes do re-render e não pode ser barrada de novo.
  const descartadoRef = useRef(false);
  const descartar = () => {
    descartadoRef.current = true;
    setDescartado(true);
  };
  const sujo = !descartado && (atual === null || Object.keys(diferenca(original, atual, fuso)).length > 0);
  const navigation = useNavigation();
  // Guarda única de saída: com a raiz em Stack, o beforeRemove cobre o voltar do Android e o router.back().
  usePreventRemove(sujo, ({ data }) => {
    if (descartadoRef.current) navigation.dispatch(data.action);
    else setSaindo({ continuar: () => navigation.dispatch(data.action) });
  });
  // Navegar para outra tela (push) não remove esta, então o link passa pela mesma pergunta.
  const sair = (ir: () => void) => (sujo ? setSaindo({ continuar: ir }) : ir());
  const guardar = (acao: () => void) => () => (sujo ? setPedido({ tipo: "pendente", acao }) : acao());

  const executar = async (acao: () => Promise<unknown>) => {
    setErro(null);
    setOcupado(true);
    try {
      await acao();
    } catch (e) {
      setErro(mensagemErroTarefa(e, fuso));
    } finally {
      setOcupado(false);
    }
  };

  const salvar = (corpo: EdicaoTarefa, confirmar = false) =>
    executar(async () => {
      try {
        await editar(tarefa.id, corpo, confirmar);
      } catch (e) {
        const itens = afetadasDoConflito(e, fuso);
        if (!itens) throw e;
        setPedido({ tipo: "conflito", corpo, itens });
      }
    });

  const aoSalvar = (atual: Formulario) => {
    setErro(null);
    const corpo = diferenca(original, atual, fuso);
    if (Object.keys(corpo).length > 0) void salvar(corpo);
  };

  const aoConcluir = () =>
    void executar(async () => {
      const r = await concluir(tarefa.id);
      if (!r.ok) setPedido({ tipo: "concluir", quantidade: r.filhosAbertos });
    });

  const confirmarPedido = () => {
    const p = pedido;
    setPedido(null);
    if (p?.tipo === "conflito") void salvar(p.corpo, true);
    if (p?.tipo === "concluir") void executar(() => concluir(tarefa.id, true));
    if (p?.tipo === "pendente") {
      descartar();
      p.acao();
    }
    if (p?.tipo === "excluir")
      void executar(async () => {
        await excluir(tarefa.id);
        descartar();
        if (router.canGoBack()) router.back();
        else router.replace("/inicio");
      });
  };

  const aberta = tarefa.estado === "aberta";
  const calculado = tarefa.tem_filhos && !tarefa.datas_fixas;
  const efetivo = [tarefa.periodo_efetivo.inicio, tarefa.periodo_efetivo.fim].map((d) => (d ? diaMes(d, fuso) : "…")).join(" – ");
  const temPeriodo = !!(tarefa.periodo_efetivo.inicio || tarefa.periodo_efetivo.fim);
  const nomesCategorias = categorias.filter((c) => tarefa.categoria_ids.includes(c.id)).map((c) => c.nome);
  const origem = origens.find((o) => o.id === tarefa.origem_id);
  const caminho = [setor?.nome ?? "Área", pai ? `${pai.codigo} ${pai.nome}` : null].filter(Boolean).join(" › ");

  return (
    <View testID="tarefa" style={{ flex: 1, backgroundColor: t.fundo }}>
      <Tela bordas={[]} estiloConteudo={{ paddingBottom: 32, backgroundColor: t.fundo }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16, gap: 6 }}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Codigo codigo={tarefa.codigo} cor={corDoSetor(tarefa.setor_id)} />
            {!aberta && <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{tarefa.estado === "concluida" ? "Concluída" : "Cancelada"}</Text>}
          </View>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            {tarefa.nome}
          </Text>
          <Pressable
            accessibilityRole="link"
            hitSlop={8}
            onPress={() => sair(() => router.push(tarefa.pai_id ? `/tarefa/${tarefa.pai_id}` : `/setor/${tarefa.setor_id}`))}
          >
            <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{caminho}</Text>
          </Pressable>
          {(tarefa.tem_filhos || tarefa.progresso > 0) && <BarraProgresso valor={tarefa.progresso} />}
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          <AvisoOffline />
          {!online && <Text style={{ color: t.texto2, fontSize: 12 }}>Indisponível offline. Edite quando a conexão voltar.</Text>}
          {nomesCategorias.length > 0 && <Text style={{ color: t.texto2 }}>{`Categorias: ${nomesCategorias.join(", ")}`}</Text>}
          {origem && <Text style={{ color: t.texto2 }}>{`Origem: ${origem.nome}`}</Text>}
          <FormularioTarefa
            inicial={original}
            editavel={editavel}
            fuso={fuso}
            erro={erro}
            datasEditaveis={!calculado}
            infoDatas={
              <>
                {temPeriodo && <Text style={{ color: t.texto2 }}>{`Período efetivo: ${efetivo}`}</Text>}
                {tarefa.tem_filhos && (
                  <SomenteLeitura texto={`Datas fixas: ${tarefa.datas_fixas ? "período definido por você" : "calculado pelas subtarefas"}`} />
                )}
              </>
            }
            extras={
              <>
                {tarefa.recorrencia && (
                  <Grupo titulo="Recorrência">
                    <SomenteLeitura texto={textoRecorrencia(tarefa.recorrencia)} />
                  </Grupo>
                )}
                {tarefa.janelas.length > 0 && (
                  <Grupo titulo="Janelas">
                    {tarefa.janelas.map((j, i) => (
                      <Text key={i} style={{ color: t.texto }}>
                        {textoJanela(j)}
                      </Text>
                    ))}
                    <Text style={{ color: t.texto2, fontSize: 12 }}>{EDITE_NO_PC}</Text>
                  </Grupo>
                )}
                <Grupo titulo="Mover">
                  <SomenteLeitura texto="Mover para outra área ou pai" />
                </Grupo>
              </>
            }
            aoAlterar={setAtual}
            botoes={[{ texto: "Salvar", aoSalvar }]}
          />
        </View>
      </Tela>
      <View
        testID="barra-acoes"
        style={{ flexDirection: "row", gap: 8, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 + insets.bottom, borderTopWidth: 1, borderTopColor: t.divisoria, backgroundColor: t.fundo }}
      >
        {aberta ? (
          <>
            <Button style={{ flex: 1 }} mode="contained" icon="check" accessibilityLabel="Concluir" disabled={!editavel} onPress={guardar(aoConcluir)}>
              Concluir
            </Button>
            <Button style={{ flex: 1 }} mode="outlined" accessibilityLabel="Cancelar tarefa" disabled={!editavel} onPress={guardar(() => void executar(() => cancelar(tarefa.id)))}>
              Cancelar
            </Button>
          </>
        ) : (
          <Button style={{ flex: 1 }} mode="contained" icon="restore" accessibilityLabel="Reabrir" disabled={!editavel} onPress={guardar(() => void executar(() => reabrir(tarefa.id)))}>
            Reabrir
          </Button>
        )}
        <Button mode="text" icon="delete-outline" textColor={t.atrasada} accessibilityLabel="Excluir" disabled={!editavel} onPress={guardar(() => setPedido({ tipo: "excluir" }))}>
          Excluir
        </Button>
      </View>
      {pedido?.tipo === "conflito" && (
        <Confirmacao titulo="Ajustar o período das subtarefas?" itens={pedido.itens} onConfirmar={confirmarPedido} onCancelar={() => setPedido(null)} />
      )}
      {pedido?.tipo === "concluir" && (
        <Confirmacao
          titulo={`Concluir ${tarefa.codigo} mesmo assim?`}
          itens={[`${pedido.quantidade} ${pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={confirmarPedido}
          onCancelar={() => setPedido(null)}
        />
      )}
      {pedido?.tipo === "pendente" && (
        <Confirmacao
          titulo="Há alterações não salvas"
          itens={["Salve antes ou descarte as alterações para continuar."]}
          textoConfirmar="Descartar"
          onConfirmar={confirmarPedido}
          onCancelar={() => setPedido(null)}
        />
      )}
      {saindo && (
        <Confirmacao
          titulo="Descartar alterações?"
          itens={["As alterações não salvas serão perdidas."]}
          textoConfirmar="Descartar"
          onConfirmar={() => {
            const s = saindo;
            setSaindo(null);
            descartar();
            s.continuar();
          }}
          onCancelar={() => setSaindo(null)}
        />
      )}
      {pedido?.tipo === "excluir" && (
        <Confirmacao titulo={`Excluir ${tarefa.codigo}?`} itens={["Esta ação não pode ser desfeita."]} onConfirmar={confirmarPedido} onCancelar={() => setPedido(null)} />
      )}
    </View>
  );
}

export default function TelaTarefa() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const tarefa = useTarefa(id);
  const prefs = usePreferencias();
  if (tarefa.isPending || prefs.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!tarefa.data || !prefs.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar a tarefa.
        </Text>
      </View>
    );
  }
  const tf = tarefa.data.dados;
  return <Detalhe key={`${tf.id}:${tf.alterada_em}`} tarefa={tf} fuso={prefs.data.dados.fuso} />;
}
