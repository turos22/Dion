import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, TextInput } from "react-native-paper";
import { MensagemErro } from "./Botao";
import { FotoArea } from "./FotoArea";
import { escolherFoto, useAcoesFoto } from "../dados/fotos";
import { mensagemErroSetor, type Setor } from "../dados/setores";
import { PALETA, RAIO, useTema } from "../tema";

const PREFIXO = /^[A-Za-z]{2,5}$/;

export type EntradaCriar = { nome: string; prefixo: string; cor?: string; descricao?: string; foto?: string };
export type EntradaEditar = { nome?: string; descricao?: string | null };

type Props =
  | { modo: "criar"; online: boolean; onEnviar: (c: EntradaCriar) => Promise<void>; onCancelar?: () => void }
  | { modo: "editar"; setor: Setor; online: boolean; onEnviar: (c: EntradaEditar) => Promise<void>; onCancelar: () => void };

export function FormularioArea(props: Props) {
  const t = useTema();
  const setor = props.modo === "editar" ? props.setor : null;
  const [nome, setNome] = useState(setor?.nome ?? "");
  const [prefixo, setPrefixo] = useState("");
  const [cor, setCor] = useState<string | null>(null);
  const [descricao, setDescricao] = useState(setor?.descricao ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [foto, setFoto] = useState<string | null>(null);
  const [mexendoFoto, setMexendoFoto] = useState(false);
  const acoesFoto = useAcoesFoto();
  const temFoto = props.modo === "editar" ? !!props.setor.foto_versao : !!foto;

  const comFoto = async (acao: () => Promise<void>) => {
    setErro(null);
    setMexendoFoto(true);
    try {
      await acao();
    } catch {
      setErro("Não foi possível atualizar a foto. Tente de novo.");
    }
    setMexendoFoto(false);
  };
  const trocarFoto = () =>
    comFoto(async () => {
      const uri = await escolherFoto();
      if (!uri) return;
      if (props.modo === "editar") await acoesFoto.enviar(props.setor.id, uri);
      else setFoto(uri);
    });
  const removerFoto = () =>
    comFoto(async () => {
      if (props.modo === "editar") await acoesFoto.remover(props.setor.id);
      else setFoto(null);
    });

  const enviar = async () => {
    setErro(null);
    if (!nome.trim()) return setErro("Informe o nome da área.");
    if (props.modo === "criar" && !PREFIXO.test(prefixo)) return setErro("O prefixo deve ter de 2 a 5 letras.");
    setEnviando(true);
    try {
      if (props.modo === "criar") {
        await props.onEnviar({ nome: nome.trim(), prefixo: prefixo.toUpperCase(), ...(cor ? { cor } : {}), ...(descricao.trim() ? { descricao: descricao.trim() } : {}), ...(foto ? { foto } : {}) });
      } else {
        const corpo: EntradaEditar = {};
        if (nome.trim() !== props.setor.nome.trim()) corpo.nome = nome.trim();
        if (descricao.trim() !== (props.setor.descricao ?? "").trim()) corpo.descricao = descricao.trim() || null;
        if (Object.keys(corpo).length > 0) await props.onEnviar(corpo);
        else props.onCancelar();
      }
    } catch (x) {
      setErro(mensagemErroSetor(x));
      setEnviando(false);
      return;
    }
    setEnviando(false);
  };

  return (
    <View style={{ gap: 10, padding: 12, borderRadius: RAIO, backgroundColor: t.superficieSuave }}>
      <TextInput mode="outlined" label="Nome" accessibilityLabel="Nome" value={nome} onChangeText={setNome} />
      {props.modo === "criar" && (
        <TextInput mode="outlined" label="Prefixo" accessibilityLabel="Prefixo" value={prefixo} onChangeText={setPrefixo} maxLength={5} autoCapitalize="characters" />
      )}
      <TextInput mode="outlined" label="Descrição" accessibilityLabel="Descrição" value={descricao} onChangeText={setDescricao} maxLength={280} multiline numberOfLines={3} />
      {props.modo === "criar" && (
        <View accessibilityRole="radiogroup" accessibilityLabel="Cor" style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {PALETA.map((c) => (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityLabel={`Cor ${c}`}
              accessibilityState={{ checked: cor === c }}
              onPress={() => setCor(c)}
              hitSlop={6}
              style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: cor === c ? 3 : 0, borderColor: t.texto }}
            />
          ))}
        </View>
      )}
      {(foto || setor?.foto_versao) && (
        <View style={{ borderRadius: RAIO, overflow: "hidden" }}>
          <FotoArea setor={setor ?? { id: "", nome: "", prefixo: "", arquivado: false }} cor={t.primaria} uriLocal={foto} />
        </View>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          mode="outlined"
          icon="image"
          accessibilityLabel={temFoto ? "Trocar foto" : "Escolher foto"}
          disabled={!props.online || mexendoFoto || enviando}
          accessibilityHint={props.online ? undefined : "Indisponível sem conexão"}
          onPress={() => void trocarFoto()}
        >
          {temFoto ? "Trocar foto" : "Escolher foto"}
        </Button>
        {temFoto && (
          <Button mode="text" disabled={!props.online || mexendoFoto || enviando} onPress={() => void removerFoto()}>
            Remover foto
          </Button>
        )}
      </View>
      {erro && <MensagemErro texto={erro} />}
      <Button mode="contained" disabled={enviando || !props.online} onPress={() => void enviar()}>
        {props.modo === "criar" ? "Criar área" : "Salvar área"}
      </Button>
      {props.onCancelar && (
        <Button mode="text" onPress={props.onCancelar}>
          Cancelar
        </Button>
      )}
    </View>
  );
}
