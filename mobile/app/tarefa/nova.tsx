import { useState } from "react";
import { Text, View } from "react-native";
import { Tela } from "../../src/comum/Tela";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { Campo } from "../../src/comum/Campo";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useArvore, useTodosSetores, type NoArvore } from "../../src/dados/setores";
import { mensagemErroTarefa, useEdicaoTarefa, useUltimoSetor, type EntradaTarefa } from "../../src/dados/tarefas";
import { ERRO_DATA, dataValida } from "../../src/tarefa/formulario";
import { Opcoes } from "../../src/tarefa/Opcoes";
import { useTema } from "../../src/tema";

function achatar(nos: NoArvore[]): NoArvore["tarefa"][] {
  return nos.flatMap((n) => [n.tarefa, ...achatar(n.filhos)]);
}

function SeletorPai({ setorId, valor, onMudar }: { setorId: string; valor: string; onMudar: (v: string) => void }) {
  const arvore = useArvore(setorId);
  const candidatas = achatar(arvore.data?.dados ?? []).filter((t) => t.estado !== "concluida" && t.estado !== "cancelada");
  if (candidatas.length === 0) return null;
  return (
    <Opcoes
      titulo="Tarefa pai"
      valor={valor}
      onMudar={onMudar}
      opcoes={[{ valor: "", rotulo: "Nenhuma" }, ...candidatas.map((t) => ({ valor: t.id, rotulo: `${t.codigo} ${t.nome}` }))]}
    />
  );
}

export default function NovaTarefa() {
  const params = useLocalSearchParams<{ setor?: string; pai?: string }>();
  const router = useRouter();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const setores = useTodosSetores();
  const ultimo = useUltimoSetor();
  const prefs = usePreferencias();
  const { criar } = useEdicaoTarefa();
  const [nome, setNome] = useState("");
  const [setorEscolhido, setSetor] = useState(params.setor ?? "");
  const [data, setData] = useState("");
  const [pai, setPai] = useState(params.pai ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const ativos = (setores.data?.dados ?? []).filter((s) => !s.arquivado);
  const listaCarregada = (setores.data?.dados.length ?? 0) > 0;
  const padrao = ativos.find((s) => s.id === ultimo.data)?.id ?? (listaCarregada ? ativos[0]?.id : ultimo.data) ?? "";
  const setorId = setorEscolhido || padrao;

  const enviar = async (detalhes: boolean) => {
    setErro(null);
    if (!nome.trim() || !setorId) return setErro("Informe o nome e o setor.");
    if (data.trim() && !dataValida(data.trim())) return setErro(ERRO_DATA);
    const corpo: EntradaTarefa = { nome: nome.trim(), setor_id: setorId };
    if (data.trim()) Object.assign(corpo, { dia_inteiro: true, inicio_dia: data.trim(), fim_dia: data.trim() });
    if (online && pai) corpo.pai_id = pai;
    setEnviando(true);
    try {
      const nova = await criar(corpo);
      if (nova && detalhes) return router.replace(`/tarefa/${nova.id}`);
      if (nova && corpo.pai_id) return router.replace(`/tarefa/${corpo.pai_id}`);
      router.replace("/inicio");
    } catch (e) {
      setErro(mensagemErroTarefa(e, prefs.data?.dados.fuso ?? "UTC"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <Tela bordas={[]} estiloConteudo={{ paddingBottom: 32, backgroundColor: t.fundo }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            Nova tarefa
          </Text>
        </View>
        <View style={{ padding: 16, gap: 14 }}>
          <AvisoOffline />
          {erro && <MensagemErro texto={erro} />}
          <Campo rotulo="Nome" value={nome} onChangeText={setNome} autoFocus />
          <Opcoes
            titulo="Setor"
            valor={setorId}
            onMudar={(v) => {
              setSetor(v);
              setPai("");
            }}
            opcoes={ativos.map((s) => ({ valor: s.id, rotulo: s.nome }))}
          />
          <Campo rotulo="Data (AAAA-MM-DD)" value={data} onChangeText={setData} placeholder="Opcional" autoCapitalize="none" />
          {online && setorId && <SeletorPai setorId={setorId} valor={pai} onMudar={setPai} />}
          {!online && <Text style={{ color: t.texto2, fontSize: 12 }}>Sem conexão: a tarefa fica pendente e é enviada quando a conexão voltar.</Text>}
          <Botao texto="Criar" aoTocar={() => void enviar(false)} desabilitado={enviando} />
          {online && <Botao secundario texto="Criar e ver detalhes" aoTocar={() => void enviar(true)} desabilitado={enviando} />}
        </View>
      </Tela>
    </View>
  );
}
