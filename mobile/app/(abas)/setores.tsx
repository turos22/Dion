import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Button, Card } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { hojeNoFuso } from "@dion/nucleo";
import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { FormularioArea } from "../../src/comum/FormularioArea";
import { LinhaItem } from "../../src/comum/LinhaItem";
import { Tela } from "../../src/comum/Tela";
import { useEmAberto, type Item } from "../../src/dados/emAberto";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias } from "../../src/dados/preferencias";
import { contarFolhas, useAcoesSetor, useArvoresEmCache, useCorDoSetor, useTodosSetores, type Setor } from "../../src/dados/setores";
import { useConclusao, useFilaPendente } from "../../src/dados/tarefas";
import { useTema } from "../../src/tema";

function textoContagem(abertas: number, atrasadas: number): string {
  const a = `${abertas} ${abertas === 1 ? "aberta" : "abertas"}`;
  return atrasadas > 0 ? `${a} · ${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}` : a;
}

const COLUNA = { width: "48%", flexGrow: 0 } as const;

function CartaoArea({ setor, cor, contagem, onAbrir }: { setor: Setor; cor: string; contagem: string; onAbrir: () => void }) {
  const t = useTema();
  return (
    <Pressable style={COLUNA} onPress={onAbrir} accessibilityRole="link" accessibilityLabel={`Abrir área ${setor.nome}`}>
    <Card mode="outlined">
      <View style={{ height: 6, backgroundColor: cor }} />
      <Card.Content style={{ paddingTop: 10, paddingBottom: 12, gap: 4 }}>
        <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{setor.nome}</Text>
        {!!setor.descricao && (
          <Text numberOfLines={3} style={{ color: t.texto2, fontSize: 12 }}>
            {setor.descricao}
          </Text>
        )}
        {contagem !== "" && <Text style={{ color: t.texto2, fontSize: 11 }}>{contagem}</Text>}
      </Card.Content>
    </Card>
    </Pressable>
  );
}

export default function Areas() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const insets = useSafeAreaInsets();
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
  const emAberto = useEmAberto();
  const pendentes = useFilaPendente();
  const { marcar, pedido, confirmar, cancelar, falha } = useConclusao();
  const [novo, setNovo] = useState(false);
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [verEmAberto, setVerEmAberto] = useState(false);

  if (todos.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", gap: 8 }}>
        <ActivityIndicator color={t.primaria} />
        <Text style={{ color: t.texto2 }}>Carregando…</Text>
      </View>
    );
  }
  if (!todos.data) {
    return (
      <View style={{ flex: 1, backgroundColor: t.fundo, alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          Não foi possível carregar as áreas.
        </Text>
      </View>
    );
  }

  const ativas = lista.filter((s) => !s.arquivado);
  const arquivadas = lista.filter((s) => s.arquivado);
  const abertos = emAberto.data?.dados ?? [];
  const corDe = (i: Item) => corDoSetor(i.setor_id, i.setor_cor);

  const contagem = (s: Setor) => {
    const arvore = arvores.get(s.id);
    if (!arvore || !fuso || !hoje) return "";
    const c = contarFolhas(arvore, hoje, fuso);
    return textoContagem(c.abertas, c.atrasadas);
  };
  const cartao = (s: Setor) => <CartaoArea key={s.id} setor={s} cor={corDoSetor(s.id, s.cor)} contagem={contagem(s)} onAbrir={() => router.push(`/setor/${s.id}`)} />;

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo }}>
      <Tela testID="tela-areas" bordas={[]} estiloConteudo={{ paddingBottom: espacoAbas, backgroundColor: t.fundo }}>
        <View style={{ backgroundColor: t.primaria, paddingTop: 20 + insets.top, paddingHorizontal: 16, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={{ color: t.textoTopo, fontSize: 20, fontWeight: "700" }}>
            Áreas
          </Text>
          <Text style={{ color: t.textoTopo2, fontSize: 12 }}>{`${ativas.length} ${ativas.length === 1 ? "área" : "áreas"}`}</Text>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12 }}>
          <AvisoOffline />
          {falha && (
            <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
              {falha}
            </Text>
          )}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
            {ativas.map(cartao)}
            <Pressable
              style={{ ...COLUNA, opacity: online ? 1 : 0.5 }}
              disabled={!online || novo}
              onPress={() => setNovo(true)}
              accessibilityRole="button"
              accessibilityLabel="Nova área"
              accessibilityState={{ disabled: !online || novo }}
              accessibilityHint={online ? undefined : "Indisponível sem conexão"}
            >
              <Card mode="outlined" style={{ borderStyle: "dashed" }}>
                <Card.Content style={{ minHeight: 80, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ color: t.primaria, fontWeight: "700" }}>+ Nova área</Text>
                </Card.Content>
              </Card>
            </Pressable>
          </View>
          {novo && <FormularioArea modo="criar" online={online} onEnviar={async (c) => { await criar(c); setNovo(false); }} onCancelar={() => setNovo(false)} />}
          {arquivadas.length > 0 && (
            <>
              <Button mode="contained-tonal" accessibilityState={{ expanded: verArquivadas }} onPress={() => setVerArquivadas((v) => !v)}>
                {`Arquivadas (${arquivadas.length})`}
              </Button>
              {verArquivadas && <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>{arquivadas.map(cartao)}</View>}
            </>
          )}
          <Button mode="contained-tonal" accessibilityState={{ expanded: verEmAberto }} onPress={() => setVerEmAberto((v) => !v)}>
            {`Em aberto (${abertos.length})`}
          </Button>
          {verEmAberto &&
            abertos.map((i) => (
              <LinhaItem
                key={i.tarefa_id}
                item={i}
                cor={corDe(i)}
                meta={i.caminho[i.caminho.length - 1] ?? ""}
                pendente={hoje ? pendentes.has(`${i.tarefa_id}|${hoje}`) : false}
                offline={!online}
                onAbrir={() => router.push(`/tarefa/${i.tarefa_id}`)}
                onMarcar={() => hoje && void marcar(i, hoje)}
              />
            ))}
        </View>
      </Tela>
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
