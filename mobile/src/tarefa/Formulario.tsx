import { useEffect, useState, type ReactNode } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { Button, Chip, IconButton, SegmentedButtons, TextInput } from "react-native-paper";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { COR_PRIORIDADE, ROTULO_PRIORIDADE, type Formulario as Dados, type Prioridade } from "@dion/nucleo";
import { MensagemErro } from "../comum/Botao";
import { RAIO, sombraCartao, useTema } from "../tema";
import { useSituacaoGoogle } from "../dados/integracoes";
import { deDataBr, juntar, mascaraData, mascaraHora, separarBr, type CamposData } from "./campos";

const PRIORIDADES = Object.keys(COR_PRIORIDADE) as Prioridade[];

export type BotaoFormulario = { texto: string; secundario?: boolean; aoSalvar: (f: Dados) => void };

type Props = {
  inicial: Dados;
  editavel: boolean;
  fuso: string;
  botoes: BotaoFormulario[];
  erro?: string | null;
  area?: { opcoes: { valor: string; rotulo: string }[]; valor: string; onMudar: (v: string) => void };
  datasEditaveis?: boolean;
  infoDatas?: ReactNode;
  depoisDaArea?: ReactNode;
  extras?: ReactNode;
  aoAlterar?: (atual: Dados | null) => void;
  // Presente quando a IA está disponível: pede um rascunho de Motivo/Como/Porque.
  sugerir?: () => Promise<{ motivo: string; como: string; porque: string }>;
  mensagemErroSugerir?: (e: unknown) => string;
};

function Titulo({ texto }: { texto: string }) {
  const t = useTema();
  return (
    <Text accessibilityRole="header" style={{ fontSize: 13, fontWeight: "700", color: t.texto2, marginTop: 2 }}>
      {texto}
    </Text>
  );
}

// Cartão que agrupa campos da tarefa (visual Android: grupos em cartões brancos).
function Cartao({ testID, children }: { testID: string; children: ReactNode }) {
  const t = useTema();
  return <View testID={testID} style={[{ backgroundColor: t.fundo, borderRadius: RAIO, padding: 14, gap: 12 }, sombraCartao(t)]}>{children}</View>;
}

function abrirSeletor(modo: "date" | "time", atual: CamposData, aoEscolher: (d: Date) => void) {
  if (Platform.OS !== "android") return;
  const iso = deDataBr(atual.data);
  const base = iso ? new Date(`${iso}T${atual.hora || "09:00"}:00`) : new Date();
  DateTimePickerAndroid.open({ value: base, mode: modo, is24Hour: true, onValueChange: (_e, d) => aoEscolher(d) });
}

const dois = (n: number) => String(n).padStart(2, "0");

function CampoData({ rotulo, valor, onMudar, comHora, editavel }: { rotulo: "início" | "fim"; valor: CamposData; onMudar: (c: CamposData) => void; comHora: boolean; editavel: boolean }) {
  const cap = rotulo === "início" ? "Início" : "Fim";
  return (
    // Data e hora em linhas próprias: lado a lado, dd/mm/aaaa não cabia em 360dp.
    <View style={{ gap: 8 }}>
      <View testID={`linha-data-${rotulo}`} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <TextInput
          mode="outlined"
          style={{ flex: 1 }}
          label={`Data de ${rotulo}`}
          accessibilityLabel={`Data de ${rotulo}`}
          placeholder="dd/mm/aaaa"
          keyboardType="number-pad"
          value={valor.data}
          editable={editavel}
          onChangeText={(v) => onMudar({ ...valor, data: mascaraData(v) })}
        />
        <IconButton
          icon="calendar"
          accessibilityLabel={`Escolher data de ${rotulo}`}
          disabled={!editavel}
          onPress={() => abrirSeletor("date", valor, (d) => onMudar({ ...valor, data: `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}` }))}
        />
      </View>
      {comHora && (
        <View testID={`linha-hora-${rotulo}`} style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <TextInput
            mode="outlined"
            style={{ flex: 1 }}
            label={`Hora de ${rotulo}`}
            accessibilityLabel={`Hora de ${rotulo}`}
            placeholder="HH:MM"
            keyboardType="number-pad"
            value={valor.hora}
            editable={editavel}
            onChangeText={(v) => onMudar({ ...valor, hora: mascaraHora(v) })}
          />
          <IconButton
            icon="clock-outline"
            accessibilityLabel={`Escolher hora de ${cap.toLowerCase()}`}
            disabled={!editavel}
            onPress={() => abrirSeletor("time", valor, (d) => onMudar({ ...valor, hora: `${dois(d.getHours())}:${dois(d.getMinutes())}` }))}
          />
        </View>
      )}
    </View>
  );
}

export function Formulario({ inicial, editavel, fuso, botoes, erro, area, datasEditaveis = true, infoDatas, depoisDaArea, extras, aoAlterar, sugerir, mensagemErroSugerir }: Props) {
  const t = useTema();
  const googleConectado = useSituacaoGoogle().data?.conectada ?? false;
  const [form, setForm] = useState(inicial);
  const [inicio, setInicio] = useState<CamposData>(() => separarBr(inicial.inicio));
  const [fim, setFim] = useState<CamposData>(() => separarBr(inicial.fim));
  const [novaMeta, setNovaMeta] = useState("");
  const [reflexao, setReflexao] = useState(false);
  const [sugerindo, setSugerindo] = useState(false);
  const [erroSugestao, setErroSugestao] = useState<string | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const mudar = (p: Partial<Dados>) => setForm((f) => ({ ...f, ...p }));

  const trocarModo = (diaInteiro: boolean) => {
    const hora = (c: CamposData) => (diaInteiro ? "" : c.data ? c.hora || "09:00" : "");
    setInicio((c) => ({ ...c, hora: hora(c) }));
    setFim((c) => ({ ...c, hora: hora(c) }));
    mudar({ dia_inteiro: diaInteiro });
  };

  // Rascunho da IA preenche só os campos vazios; o usuário revisa e salva normalmente.
  const pedirSugestao = async () => {
    if (!sugerir) return;
    setSugerindo(true);
    setErroSugestao(null);
    try {
      const r = await sugerir();
      setForm((f) => ({
        ...f,
        motivo: f.motivo.trim() ? f.motivo : r.motivo,
        como: f.como.trim() ? f.como : r.como,
        porque: f.porque.trim() ? f.porque : r.porque,
      }));
      setReflexao(true);
    } catch (e) {
      setErroSugestao(mensagemErroSugerir ? mensagemErroSugerir(e) : "Não foi possível sugerir. Tente de novo.");
    } finally {
      setSugerindo(false);
    }
  };

  const adicionarMeta = () => {
    const texto = novaMeta.trim();
    if (!texto) return;
    mudar({ metas: [...form.metas, { texto, feita: false }] });
    setNovaMeta("");
  };

  const montar = (): Dados | string => {
    const i = juntar(inicio, form.dia_inteiro);
    const f = juntar(fim, form.dia_inteiro);
    if ("erro" in i) return i.erro;
    if ("erro" in f) return f.erro;
    return { ...form, lembrete: form.lembrete.trim(), inicio: i.valor, fim: f.valor };
  };

  useEffect(() => {
    if (!aoAlterar) return;
    const m = montar();
    aoAlterar(typeof m === "string" ? null : m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, inicio, fim]);

  const salvar = (b: BotaoFormulario) => {
    setErroLocal(null);
    if (!form.nome.trim()) return setErroLocal("Informe o nome.");
    const i = juntar(inicio, form.dia_inteiro);
    const f = juntar(fim, form.dia_inteiro);
    const falha = "erro" in i ? i.erro : "erro" in f ? f.erro : null;
    if (falha) return setErroLocal(falha);
    if (form.lembrete.trim() && !/^\d+$/.test(form.lembrete.trim())) return setErroLocal("Lembrete inválido. Use minutos.");
    b.aoSalvar({ ...form, lembrete: form.lembrete.trim(), inicio: "valor" in i ? i.valor : "", fim: "valor" in f ? f.valor : "" });
  };

  const mensagem = erroLocal ?? erro;
  const feitas = form.metas.filter((m) => m.feita).length;

  return (
    <View testID="formulario-tarefa" style={{ gap: 12 }}>
      {mensagem && <MensagemErro texto={mensagem} />}
      <Cartao testID="cartao-nome">
        <TextInput mode="outlined" label="Nome" accessibilityLabel="Nome" value={form.nome} editable={editavel} onChangeText={(v) => mudar({ nome: v })} />
        <Titulo texto={form.metas.length > 0 ? `Metas ${feitas}/${form.metas.length}` : "Metas"} />
        {form.metas.map((m, i) => (
          <View key={m.id ?? `n${i}`} style={{ flexDirection: "row", alignItems: "center" }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={m.texto}
              accessibilityState={{ checked: m.feita, disabled: !editavel }}
              disabled={!editavel}
              onPress={() => mudar({ metas: form.metas.map((x, k) => (k === i ? { ...x, feita: !x.feita } : x)) })}
              style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 }}
            >
              <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1, borderColor: t.primaria, backgroundColor: m.feita ? t.primaria : "transparent" }} />
              <Text style={{ color: t.texto, textDecorationLine: m.feita ? "line-through" : "none" }}>{m.texto}</Text>
            </Pressable>
            <IconButton icon="close" accessibilityLabel={`Remover meta ${m.texto}`} disabled={!editavel} onPress={() => mudar({ metas: form.metas.filter((_, k) => k !== i) })} />
          </View>
        ))}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <TextInput
            mode="outlined"
            dense
            style={{ flex: 1 }}
            label="Nova meta"
            accessibilityLabel="Nova meta"
            value={novaMeta}
            editable={editavel}
            onChangeText={setNovaMeta}
            onSubmitEditing={adicionarMeta}
            returnKeyType="done"
          />
          <IconButton icon="plus" mode="contained" accessibilityLabel="Adicionar meta" disabled={!editavel || !novaMeta.trim()} onPress={adicionarMeta} />
        </View>

      </Cartao>
      <Cartao testID="cartao-detalhes">
        {area && (
          <>
            <Titulo texto="Área" />
            <View accessibilityRole="radiogroup" accessibilityLabel="Área" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {area.opcoes.map((o) => (
                <Chip key={o.valor} accessibilityRole="radio" accessibilityLabel={o.rotulo} selected={o.valor === area.valor} showSelectedOverlay disabled={!editavel} onPress={() => area.onMudar(o.valor)}>
                  {o.rotulo}
                </Chip>
              ))}
            </View>
          </>
        )}
        {depoisDaArea}

        <Titulo texto="Datas" />
        {infoDatas}
        {datasEditaveis && (
          <>
            <SegmentedButtons
              value={form.dia_inteiro ? "dia" : "hora"}
              onValueChange={(v) => trocarModo(v === "dia")}
              buttons={[
                { value: "dia", label: "Dia inteiro", accessibilityLabel: "Dia inteiro", icon: "calendar-today", disabled: !editavel },
                { value: "hora", label: "Com horário", accessibilityLabel: "Com horário", icon: "clock-outline", disabled: !editavel },
              ]}
            />
            <Text style={{ color: t.texto2, fontSize: 12 }}>
              {form.dia_inteiro ? "Dia inteiro: fica atrasada só depois do fim do dia de fim." : "Com horário: fica atrasada depois da hora de fim."}
            </Text>
            <CampoData rotulo="início" valor={inicio} onMudar={setInicio} comHora={!form.dia_inteiro} editavel={editavel} />
            <CampoData rotulo="fim" valor={fim} onMudar={setFim} comHora={!form.dia_inteiro} editavel={editavel} />
            <Text style={{ color: t.texto2, fontSize: 12 }}>{`Horários no fuso ${fuso}.`}</Text>
          </>
        )}

        <TextInput
          mode="outlined"
          label="Lembrete (minutos antes)"
          accessibilityLabel="Lembrete (minutos antes)"
          keyboardType="number-pad"
          value={form.lembrete}
          editable={editavel}
          onChangeText={(v) => mudar({ lembrete: v })}
        />
        {form.lembrete.trim() !== "" && (
          <>
            <Text style={{ color: t.texto2, fontSize: 12 }}>Avisar no</Text>
            <SegmentedButtons
              value={form.lembrete_destino}
              onValueChange={(v) => mudar({ lembrete_destino: v as Dados["lembrete_destino"] })}
              buttons={[
                { value: "app", label: "App", accessibilityLabel: "App", disabled: !editavel },
                { value: "google", label: "Google", accessibilityLabel: "Google", disabled: !editavel || !googleConectado },
                { value: "ambos", label: "Ambos", accessibilityLabel: "Ambos", disabled: !editavel || !googleConectado },
              ]}
            />
            {!googleConectado && <Text style={{ color: t.texto2, fontSize: 12 }}>Conecte o Google Agenda nas Configurações.</Text>}
          </>
        )}

        <Titulo texto="Prioridade" />
        <View accessibilityRole="radiogroup" accessibilityLabel="Prioridade" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {PRIORIDADES.map((p) => {
            const marcado = form.prioridade === p;
            const cor = COR_PRIORIDADE[p];
            return (
              <Chip
                key={p}
                testID={`prioridade-${p}`}
                accessibilityRole="radio"
                accessibilityLabel={ROTULO_PRIORIDADE[p]}
                selected={marcado}
                disabled={!editavel}
                onPress={() => mudar({ prioridade: p })}
                selectedColor={marcado ? "#FFFFFF" : cor}
                style={{ backgroundColor: marcado ? cor : "transparent", borderColor: cor, borderWidth: 1 }}
              >
                {ROTULO_PRIORIDADE[p]}
              </Chip>
            );
          })}
        </View>

      </Cartao>
      <Cartao testID="cartao-textos">
        <TextInput
          mode="outlined"
          label="Descrição"
          accessibilityLabel="Descrição"
          multiline
          numberOfLines={4}
          style={{ minHeight: 104 }}
          value={form.descricao}
          editable={editavel}
          onChangeText={(v) => mudar({ descricao: v })}
        />

        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Button
            mode="text"
            icon={reflexao ? "chevron-up" : "chevron-down"}
            accessibilityLabel="Reflexão"
            accessibilityState={{ expanded: reflexao }}
            onPress={() => setReflexao((r) => !r)}
          >
            Reflexão
          </Button>
          {sugerir && (
            <Button mode="text" accessibilityLabel="Sugerir reflexão" loading={sugerindo} disabled={!editavel || sugerindo} onPress={() => void pedirSugestao()}>
              ✨ Sugerir
            </Button>
          )}
        </View>
        {erroSugestao && (
          <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
            {erroSugestao}
          </Text>
        )}
        {reflexao && (
          <View style={{ gap: 10 }}>
            <TextInput mode="outlined" label="Motivo" accessibilityLabel="Motivo" multiline value={form.motivo} editable={editavel} onChangeText={(v) => mudar({ motivo: v })} />
            <TextInput mode="outlined" label="Como" accessibilityLabel="Como" multiline value={form.como} editable={editavel} onChangeText={(v) => mudar({ como: v })} />
            <TextInput mode="outlined" label="Porque" accessibilityLabel="Porque" multiline value={form.porque} editable={editavel} onChangeText={(v) => mudar({ porque: v })} />
          </View>
        )}

      </Cartao>
      {extras}

      <View style={{ gap: 8, marginTop: 4 }}>
        {botoes.map((b) => (
          <Button key={b.texto} mode={b.secundario ? "outlined" : "contained"} accessibilityLabel={b.texto} disabled={!editavel} onPress={() => salvar(b)}>
            {b.texto}
          </Button>
        ))}
      </View>
    </View>
  );
}
