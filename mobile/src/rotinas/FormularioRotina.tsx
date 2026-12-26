import { useState, type ReactNode } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { Button, TextInput } from "react-native-paper";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { MensagemErro } from "../comum/Botao";
import { Confirmacao } from "../comum/Confirmacao";
import { PALETA, RAIO, sombraCartao, useTema } from "../tema";
import { mensagemErroRotina, type EntradaRotina } from "../dados/rotinas";
import { ICONES } from "./catalogo";


export const DIAS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MAX_HORARIOS = 6;
const dois = (n: number) => String(n).padStart(2, "0");

export type DadosRotina = { nome: string; icone: string; cor: string | null; frase: string; dias_semana: number[]; horarios: string[]; ativa: boolean };

export const rotinaVazia = (): DadosRotina => ({ nome: "", icone: ICONES[0], cor: null, frase: "", dias_semana: [0, 1, 2, 3, 4, 5, 6], horarios: [], ativa: true });

export function entradaDe(d: DadosRotina): EntradaRotina {
  return { nome: d.nome.trim(), icone: d.icone, cor: d.cor, frase: d.frase.trim(), dias_semana: d.dias_semana, horarios: d.horarios };
}

function Cartao({ titulo, children }: { titulo?: string; children: ReactNode }) {
  const t = useTema();
  return (
    <View style={[{ backgroundColor: t.fundo, borderRadius: RAIO, padding: 14, gap: 10 }, sombraCartao(t)]}>
      {titulo && <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{titulo}</Text>}
      {children}
    </View>
  );
}

type Props = {
  modo: "criar" | "editar";
  inicial: DadosRotina;
  online: boolean;
  onEnviar: (d: DadosRotina) => Promise<void>;
  onExcluir?: () => Promise<void>;
};

export function FormularioRotina({ modo, inicial, online, onEnviar, onExcluir }: Props) {
  const t = useTema();
  const [d, setD] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const mudar = (p: Partial<DadosRotina>) => setD((x) => ({ ...x, ...p }));
  const corIcone = d.cor ?? t.primaria;

  const alternarDia = (i: number) =>
    mudar({ dias_semana: d.dias_semana.includes(i) ? d.dias_semana.filter((x) => x !== i) : [...d.dias_semana, i].sort() });
  const adicionarHorario = () =>
    DateTimePickerAndroid.open({
      value: new Date(2026, 0, 1, 8, 0),
      mode: "time",
      is24Hour: true,
      onValueChange: (_e, h) => {
        if (!h) return;
        const s = `${dois(h.getHours())}:${dois(h.getMinutes())}`;
        setD((x) => (x.horarios.includes(s) ? x : { ...x, horarios: [...x.horarios, s].sort() }));
      },
    });

  const executar = async (f: () => Promise<void>) => {
    setErro(null);
    setEnviando(true);
    try {
      await f();
    } catch (x) {
      setErro(mensagemErroRotina(x));
    }
    setEnviando(false);
  };
  const enviar = () => {
    if (!d.nome.trim()) return setErro("Informe o nome da rotina.");
    if (d.dias_semana.length === 0) return setErro("Escolha ao menos um dia.");
    void executar(() => onEnviar(d));
  };

  return (
    <View style={{ gap: 12 }}>
      <Cartao>
        <View style={{ alignItems: "center" }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: corIcone, alignItems: "center", justifyContent: "center" }}>
            <MaterialCommunityIcons name={d.icone as never} size={34} color="#FFFFFF" />
          </View>
        </View>
        <TextInput mode="outlined" label="Nome" accessibilityLabel="Nome" value={d.nome} onChangeText={(nome) => mudar({ nome })} maxLength={80} />
        <TextInput mode="outlined" label="Frase de lembrete" accessibilityLabel="Frase de lembrete" value={d.frase} onChangeText={(frase) => mudar({ frase })} maxLength={140} />
      </Cartao>
      <Cartao titulo="Ícone">
        <View accessibilityRole="radiogroup" accessibilityLabel="Ícone" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ICONES.map((i) => {
            const marcado = d.icone === i;
            return (
              <Pressable
                key={i}
                accessibilityRole="radio"
                accessibilityLabel={`Ícone ${i}`}
                accessibilityState={{ checked: marcado }}
                onPress={() => mudar({ icone: i })}
                style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: marcado ? corIcone : t.superficieSuave }}
              >
                <MaterialCommunityIcons name={i} size={22} color={marcado ? "#FFFFFF" : t.texto2} />
              </Pressable>
            );
          })}
        </View>
      </Cartao>
      <Cartao titulo="Cor">
        <View accessibilityRole="radiogroup" accessibilityLabel="Cor" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {PALETA.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityLabel={`Cor ${c}`}
              accessibilityState={{ checked: d.cor === c }}
              onPress={() => mudar({ cor: d.cor === c ? null : c })}
              hitSlop={6}
              style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: d.cor === c ? 3 : 0, borderColor: t.texto }}
            />
          ))}
        </View>
      </Cartao>
      <Cartao titulo="Dias">
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          {DIAS.map((nome, i) => {
            const ligado = d.dias_semana.includes(i);
            return (
              <Pressable
                key={nome}
                accessibilityRole="checkbox"
                accessibilityLabel={nome}
                accessibilityState={{ checked: ligado }}
                onPress={() => alternarDia(i)}
                style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: ligado ? corIcone : t.superficieSuave }}
              >
                <Text style={{ color: ligado ? "#FFFFFF" : t.texto2, fontSize: 12, fontWeight: "600" }}>{nome}</Text>
              </Pressable>
            );
          })}
        </View>
      </Cartao>
      <Cartao titulo="Horários">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          {d.horarios.map((h) => (
            <Pressable
              key={h}
              accessibilityRole="button"
              accessibilityLabel={`Remover horário ${h}`}
              onPress={() => mudar({ horarios: d.horarios.filter((x) => x !== h) })}
              style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, minHeight: 36, borderRadius: 18, backgroundColor: t.superficieSuave }}
            >
              <Text style={{ color: t.texto }}>{h}</Text>
              <MaterialCommunityIcons name="close" size={14} color={t.texto2} />
            </Pressable>
          ))}
          {d.horarios.length < MAX_HORARIOS && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Adicionar horário"
              onPress={adicionarHorario}
              style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: t.divisoria }}
            >
              <MaterialCommunityIcons name="plus" size={18} color={t.texto} />
            </Pressable>
          )}
        </View>
        {d.horarios.length === 0 && <Text style={{ color: t.texto2, fontSize: 12 }}>Sem horário, a rotina não avisa.</Text>}
      </Cartao>
      {modo === "editar" && (
        <Cartao>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: t.texto, fontSize: 15 }}>Ativa</Text>
            <Switch accessibilityLabel="Ativa" value={d.ativa} onValueChange={(ativa) => mudar({ ativa })} />
          </View>
        </Cartao>
      )}
      {erro && <MensagemErro texto={erro} />}
      <Button mode="contained" disabled={enviando || !online} accessibilityHint={online ? undefined : "Indisponível sem conexão"} onPress={enviar}>
        {modo === "criar" ? "Criar rotina" : "Salvar rotina"}
      </Button>
      {onExcluir && (
        <Button mode="text" textColor={t.atrasada} disabled={enviando || !online} onPress={() => setConfirmarExclusao(true)}>
          Excluir rotina
        </Button>
      )}
      {confirmarExclusao && onExcluir && (
        <Confirmacao
          titulo={`Excluir ${d.nome}?`}
          itens={["As marcas dos dias também serão apagadas."]}
          textoConfirmar="Excluir"
          onCancelar={() => setConfirmarExclusao(false)}
          onConfirmar={() => {
            setConfirmarExclusao(false);
            void executar(onExcluir);
          }}
        />
      )}
    </View>
  );
}
