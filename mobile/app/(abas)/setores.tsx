import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button } from "react-native-paper";
import { useRouter } from "expo-router";
import { hojeNoFuso } from "@dion/nucleo";
import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { DialogosConclusao } from "../../src/comum/DialogosConclusao";
import { FormularioArea } from "../../src/comum/FormularioArea";
import { FotoArea } from "../../src/comum/FotoArea";
import { Cabecalho } from "../../src/comum/Cabecalho";
import { Fab } from "../../src/comum/Fab";
import Animated from "react-native-reanimated";
import { useCascata } from "../../src/comum/Cascata";
import { Tela } from "../../src/comum/Tela";
import { useAcoesFoto } from "../../src/dados/fotos";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { contarFolhas, useAcoesSetor, useArvoresEmCache, useCorDoSetor, useTodosSetores, type Setor } from "../../src/dados/setores";
import { useConclusao } from "../../src/dados/tarefas";
import { RAIO, sombraCartao, useTema } from "../../src/tema";

function textoContagem(abertas: number, atrasadas: number): string {
  const a = `${abertas} ${abertas === 1 ? "aberta" : "abertas"}`;
  return atrasadas > 0 ? `${a} · ${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}` : a;
}

function CartaoArea({ setor, cor, contagem, onAbrir }: { setor: Setor; cor: string; contagem: string; onAbrir: () => void }) {
  const t = useTema();
  return (
    <Pressable
      style={[{ backgroundColor: t.fundo, borderRadius: RAIO, overflow: "hidden" }, sombraCartao(t)]}
      onPress={onAbrir}
      accessibilityRole="link"
      accessibilityLabel={`Abrir área ${setor.nome}`}
    >
      <FotoArea setor={setor} cor={cor} />
      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 14, gap: 4, minHeight: 72 }}>
        <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{setor.nome}</Text>
        {!!setor.descricao && (
          <Text numberOfLines={3} style={{ color: t.texto2, fontSize: 12 }}>
            {setor.descricao}
          </Text>
        )}
        {contagem !== "" && <Text style={{ color: t.texto2, fontSize: 12 }}>{contagem}</Text>}
      </View>
    </Pressable>
  );
}

export default function Areas() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const router = useRouter();
  const online = useOnline();
  const prefs = usePreferencias();
  const fuso = prefs.data?.dados.fuso;
  const hoje = fuso ? hojeNoFuso(fuso) : null;
  const todos = useTodosSetores();
  const corDoSetor = useCorDoSetor();
  const lista = todos.data?.dados ?? [];
  const arvores = useArvoresEmCache(lista.map((s) => s.id));
  const { criar } = useAcoesSetor();
  const conclusao = useConclusao();
  const { falha } = conclusao;
  const { enviar: enviarFoto } = useAcoesFoto();
  const [novo, setNovo] = useState(false);
  const [avisoFoto, setAvisoFoto] = useState<string | null>(null);
  const [verArquivadas, setVerArquivadas] = useState(false);
  const cascata = useCascata(!todos.isPending);

  if (todos.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!todos.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar as áreas.
        </Text>
      </View>
    );
  }

  const ativas = lista.filter((s) => !s.arquivado);
  const arquivadas = lista.filter((s) => s.arquivado);

  const contagem = (s: Setor) => {
    const arvore = arvores.get(s.id);
    if (!arvore || !fuso || !hoje) return "";
    const c = contarFolhas(arvore, hoje, fuso);
    return textoContagem(c.abertas, c.atrasadas);
  };
  const cartao = (s: Setor, i: number) => (
    <Animated.View key={s.id} entering={cascata(i)}>
      <CartaoArea setor={s} cor={corDoSetor(s.id, s.cor)} contagem={contagem(s)} onAbrir={() => router.push(`/setor/${s.id}`)} />
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <Tela testID="tela-areas" estiloConteudo={{ paddingBottom: espacoAbas }}>
        <Cabecalho titulo="Áreas" subtitulo={`${ativas.length} ${ativas.length === 1 ? "área" : "áreas"}`} />
        <View style={{ paddingHorizontal: 16, paddingTop: 4, gap: 12 }}>
          <AvisoOffline />
          {falha && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
              {falha}
            </Text>
          )}
          {avisoFoto && <Text accessibilityRole="alert" style={{ color: t.atrasada }}>{avisoFoto}</Text>}
          {novo && (
            <FormularioArea
              modo="criar"
              online={online}
              onEnviar={async ({ foto, ...c }) => {
                const s = await criar(c);
                setNovo(false);
                if (foto) await enviarFoto(s.id, foto).catch(() => setAvisoFoto("A área foi criada, mas a foto não foi enviada."));
              }}
              onCancelar={() => setNovo(false)}
            />
          )}
          <View style={{ gap: 12 }}>
            {ativas.map(cartao)}
          </View>
          {arquivadas.length > 0 && (
            <>
              <Button mode="contained-tonal" accessibilityState={{ expanded: verArquivadas }} onPress={() => setVerArquivadas((v) => !v)}>
                {`Arquivadas (${arquivadas.length})`}
              </Button>
              {verArquivadas && <View style={{ gap: 12 }}>{arquivadas.map(cartao)}</View>}
            </>
          )}
        </View>
      </Tela>
      <Fab
        rotulo="Nova área"
        onPress={() => setNovo(true)}
        aberto={novo}
        desabilitado={!online || novo}
        dica={online ? undefined : "Indisponível sem conexão"}
      />
      <DialogosConclusao c={conclusao} />
    </View>
  );
}
