import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, Switch, Text, View } from "react-native";
import { Tela } from "../../src/comum/Tela";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { diaMes, diferenca, type Formulario } from "@dion/nucleo";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { BarraProgresso } from "../../src/comum/BarraProgresso";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { Campo } from "../../src/comum/Campo";
import { Codigo } from "../../src/comum/Codigo";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useCorDoSetor, useTodosSetores } from "../../src/dados/setores";
import {
  afetadasDoConflito, mensagemErroTarefa, useAcoesTarefa, useCategorias, useEdicaoTarefa, useOrigens, useTarefa,
  type EdicaoTarefa, type Tarefa as TipoTarefa,
} from "../../src/dados/tarefas";
import { deTarefa, juntar, separar, textoJanela, textoRecorrencia, type CamposData } from "../../src/tarefa/formulario";
import { Opcoes } from "../../src/tarefa/Opcoes";
import { RAIO, useTema } from "../../src/tema";

const PRIORIDADES = [["baixa", "Baixa"], ["media", "Média"], ["alta", "Alta"], ["urgente", "Urgente"]] as const;
const EDITE_NO_PC = "Edite no computador";

type Pedido = { tipo: "conflito"; corpo: EdicaoTarefa; itens: string[] } | { tipo: "concluir"; quantidade: number };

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
  const { editar, cancelar, reabrir } = useEdicaoTarefa();
  const { concluir } = useAcoesTarefa();
  const [original] = useState(() => deTarefa(tarefa, fuso));
  const [form, setForm] = useState(original);
  const [inicio, setInicio] = useState<CamposData>(() => separar(original.inicio));
  const [fim, setFim] = useState<CamposData>(() => separar(original.fim));
  const [erro, setErro] = useState<string | null>(null);
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const mudar = (p: Partial<Formulario>) => setForm((f) => ({ ...f, ...p }));
  const editavel = online && !ocupado;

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

  const aoSalvar = () => {
    setErro(null);
    const i = juntar(inicio, form.dia_inteiro);
    const f = juntar(fim, form.dia_inteiro);
    const falha = "erro" in i ? i.erro : "erro" in f ? f.erro : null;
    if (falha) return setErro(falha);
    if (form.lembrete.trim() && !/^\d+$/.test(form.lembrete.trim())) return setErro("Lembrete inválido. Use minutos.");
    const atual = { ...form, lembrete: form.lembrete.trim(), inicio: "valor" in i ? i.valor : "", fim: "valor" in f ? f.valor : "" };
    const corpo = diferenca(original, atual, fuso);
    if (Object.keys(corpo).length > 0) void salvar(corpo);
  };

  const trocarModo = (diaInteiro: boolean) => {
    const hora = (c: CamposData) => (diaInteiro ? "" : c.data ? c.hora || "09:00" : "");
    setInicio((c) => ({ ...c, hora: hora(c) }));
    setFim((c) => ({ ...c, hora: hora(c) }));
    mudar({ dia_inteiro: diaInteiro });
  };

  const marcarMeta = (i: number) =>
    void executar(() => editar(tarefa.id, { metas: original.metas.map((m, k) => (k === i ? { ...m, feita: !m.feita } : m)) }));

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
  };

  const aberta = tarefa.estado === "aberta";
  const calculado = tarefa.tem_filhos && !tarefa.datas_fixas;
  const efetivo = [tarefa.periodo_efetivo.inicio, tarefa.periodo_efetivo.fim].map((d) => (d ? diaMes(d, fuso) : "…")).join(" – ");
  const temPeriodo = !!(tarefa.periodo_efetivo.inicio || tarefa.periodo_efetivo.fim);
  const nomesCategorias = categorias.filter((c) => tarefa.categoria_ids.includes(c.id)).map((c) => c.nome);
  const origem = origens.find((o) => o.id === tarefa.origem_id);
  const feitas = tarefa.metas.filter((m) => m.feita).length;
  const caminho = [setor?.nome ?? "Setor", pai ? `${pai.codigo} ${pai.nome}` : null].filter(Boolean).join(" › ");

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
            onPress={() => router.push(tarefa.pai_id ? `/tarefa/${tarefa.pai_id}` : `/setor/${tarefa.setor_id}`)}
          >
            <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{caminho}</Text>
          </Pressable>
          {(tarefa.tem_filhos || tarefa.progresso > 0) && <BarraProgresso valor={tarefa.progresso} />}
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          <AvisoOffline />
          {!online && <Text style={{ color: t.texto2, fontSize: 12 }}>Indisponível offline. Edite quando a conexão voltar.</Text>}
          {erro && <MensagemErro texto={erro} />}
          <View style={{ gap: 8 }}>
            {aberta ? (
              <>
                <Botao texto="Concluir" aoTocar={aoConcluir} desabilitado={!editavel} />
                <Botao secundario texto="Cancelar tarefa" aoTocar={() => void executar(() => cancelar(tarefa.id))} desabilitado={!editavel} />
              </>
            ) : (
              <Botao texto="Reabrir" aoTocar={() => void executar(() => reabrir(tarefa.id))} desabilitado={!editavel} />
            )}
          </View>

          <Grupo titulo="Reflexão">
            <Campo rotulo="Motivo" value={form.motivo} onChangeText={(v) => mudar({ motivo: v })} editable={editavel} multiline />
            <Campo rotulo="Como" value={form.como} onChangeText={(v) => mudar({ como: v })} editable={editavel} multiline />
            <Campo rotulo="Porque" value={form.porque} onChangeText={(v) => mudar({ porque: v })} editable={editavel} multiline />
          </Grupo>

          <Grupo titulo="Geral">
            <Campo rotulo="Nome" value={form.nome} onChangeText={(v) => mudar({ nome: v })} editable={editavel} />
            <Campo rotulo="Descrição" value={form.descricao} onChangeText={(v) => mudar({ descricao: v })} editable={editavel} multiline />
            <Opcoes
              titulo="Prioridade"
              valor={form.prioridade}
              onMudar={(v) => mudar({ prioridade: v as Formulario["prioridade"] })}
              opcoes={PRIORIDADES.map(([valor, rotulo]) => ({ valor, rotulo }))}
              desabilitado={!editavel}
            />
            <Campo rotulo="Lembrete (minutos antes)" value={form.lembrete} onChangeText={(v) => mudar({ lembrete: v })} editable={editavel} keyboardType="number-pad" />
            {nomesCategorias.length > 0 && <Text style={{ color: t.texto2 }}>{`Categorias: ${nomesCategorias.join(", ")}`}</Text>}
            {origem && <Text style={{ color: t.texto2 }}>{`Origem: ${origem.nome}`}</Text>}
          </Grupo>

          <Grupo titulo="Datas">
            {temPeriodo && <Text style={{ color: t.texto2 }}>{`Período efetivo: ${efetivo}`}</Text>}
            {tarefa.tem_filhos && (
              <SomenteLeitura texto={`Datas fixas: ${tarefa.datas_fixas ? "período definido por você" : "calculado pelas subtarefas"}`} />
            )}
            {!calculado && (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ color: t.texto }}>Dia inteiro</Text>
                  <Switch accessibilityLabel="Dia inteiro" value={form.dia_inteiro} onValueChange={trocarModo} disabled={!editavel} />
                </View>
                <Campo rotulo="Data de início" placeholder="AAAA-MM-DD" value={inicio.data} onChangeText={(v) => setInicio((c) => ({ ...c, data: v }))} editable={editavel} />
                {!form.dia_inteiro && (
                  <Campo rotulo="Hora de início" placeholder="HH:MM" value={inicio.hora} onChangeText={(v) => setInicio((c) => ({ ...c, hora: v }))} editable={editavel} />
                )}
                <Campo rotulo="Data de fim" placeholder="AAAA-MM-DD" value={fim.data} onChangeText={(v) => setFim((c) => ({ ...c, data: v }))} editable={editavel} />
                {!form.dia_inteiro && (
                  <Campo rotulo="Hora de fim" placeholder="HH:MM" value={fim.hora} onChangeText={(v) => setFim((c) => ({ ...c, hora: v }))} editable={editavel} />
                )}
                <Text style={{ color: t.texto2, fontSize: 12 }}>{`Horários no fuso ${fuso}.`}</Text>
              </>
            )}
          </Grupo>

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

          <Grupo titulo={tarefa.metas.length > 0 ? `Metas ${feitas}/${tarefa.metas.length}` : "Metas"}>
            {tarefa.metas.length === 0 && <Text style={{ color: t.texto2 }}>Nenhuma meta.</Text>}
            {original.metas.map((m, i) => (
              <Pressable
                key={m.id ?? i}
                accessibilityRole="checkbox"
                accessibilityLabel={m.texto}
                accessibilityState={{ checked: m.feita, disabled: !editavel }}
                disabled={!editavel}
                onPress={() => marcarMeta(i)}
                style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}
              >
                <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: t.primaria, backgroundColor: m.feita ? t.primaria : "transparent" }} />
                <Text style={{ color: t.texto, textDecorationLine: m.feita ? "line-through" : "none" }}>{m.texto}</Text>
              </Pressable>
            ))}
          </Grupo>

          <Grupo titulo="Mover">
            <SomenteLeitura texto="Mover para outro setor ou pai" />
          </Grupo>

          <View style={{ marginTop: 4, borderRadius: RAIO }}>
            <Botao texto="Salvar" aoTocar={aoSalvar} desabilitado={!editavel} />
          </View>
        </View>
      </Tela>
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
