import { useState } from "react";
import { Text, View } from "react-native";
import { Tela } from "../../src/comum/Tela";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { useArvore, useTodosSetores, type NoArvore } from "../../src/dados/setores";
import { mensagemErroTarefa, useEdicaoTarefa, useUltimoSetor } from "../../src/dados/tarefas";
import { entradaDe, formularioVazio } from "../../src/tarefa/campos";
import { Formulario } from "../../src/tarefa/Formulario";
import type { Formulario as Dados } from "@dion/nucleo";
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
  const [inicial] = useState(formularioVazio);
  const [setorEscolhido, setSetor] = useState(params.setor ?? "");
  const [pai, setPai] = useState(params.pai ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const fuso = prefs.data?.dados.fuso ?? "UTC";

  const ativos = (setores.data?.dados ?? []).filter((s) => !s.arquivado);
  const listaCarregada = (setores.data?.dados.length ?? 0) > 0;
  const padrao = ativos.find((s) => s.id === ultimo.data)?.id ?? (listaCarregada ? ativos[0]?.id : ultimo.data) ?? "";
  const setorId = setorEscolhido || padrao;

  const enviar = async (f: Dados, detalhes: boolean) => {
    setErro(null);
    if (!setorId) return setErro("Escolha a área.");
    const corpo = entradaDe(f, setorId, fuso);
    if (online && pai) corpo.pai_id = pai;
    setEnviando(true);
    try {
      const nova = await criar(corpo);
      if (nova && detalhes) return router.replace(`/tarefa/${nova.id}`);
      if (nova && corpo.pai_id) return router.replace(`/tarefa/${corpo.pai_id}`);
      router.replace("/inicio");
    } catch (e) {
      setErro(mensagemErroTarefa(e, fuso));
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
          {!online && <Text style={{ color: t.texto2, fontSize: 12 }}>Sem conexão: a tarefa fica pendente e é enviada quando a conexão voltar.</Text>}
          <Formulario
            inicial={inicial}
            editavel={!enviando}
            fuso={fuso}
            erro={erro}
            area={{
              opcoes: ativos.map((s) => ({ valor: s.id, rotulo: s.nome })),
              valor: setorId,
              onMudar: (v) => {
                setSetor(v);
                setPai("");
              },
            }}
            depoisDaArea={online && setorId ? <SeletorPai setorId={setorId} valor={pai} onMudar={setPai} /> : null}
            botoes={[
              { texto: "Criar", aoSalvar: (f) => void enviar(f, false) },
              ...(online ? [{ texto: "Criar e ver detalhes", secundario: true, aoSalvar: (f: Dados) => void enviar(f, true) }] : []),
            ]}
          />
        </View>
      </Tela>
    </View>
  );
}
