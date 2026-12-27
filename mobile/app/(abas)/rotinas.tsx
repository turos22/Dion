import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Button } from "react-native-paper";
import { useRouter } from "expo-router";
import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { Cabecalho } from "../../src/comum/Cabecalho";
import { Fab } from "../../src/comum/Fab";
import { Tela } from "../../src/comum/Tela";
import { useOnline } from "../../src/dados/leitura";
import { completaODia, separarPorHoje, useAcoesRotina, useRotinas, type Rotina } from "../../src/dados/rotinas";
import { CartaoRotina } from "../../src/rotinas/CartaoRotina";
import { useComemoracao } from "../../src/rotinas/Confete";
import Animated from "react-native-reanimated";
import { useCascata } from "../../src/comum/Cascata";
import { useHojeDoUsuario } from "../../src/rotinas/useHoje";
import { useTema } from "../../src/tema";

export default function Rotinas() {
  const t = useTema();
  const router = useRouter();
  const espacoAbas = useEspacoAbas();
  const online = useOnline();
  const consulta = useRotinas();
  const { alternar } = useAcoesRotina();
  const hoje = useHojeDoUsuario();
  const [falha, setFalha] = useState<string | null>(null);
  const { comemorar, confete } = useComemoracao();
  const cascata = useCascata(!consulta.isPending);

  if (consulta.isPending) {
    return (
      <View accessibilityRole="progressbar" style={{ flex: 1, backgroundColor: t.fundo2, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={t.primaria} />
      </View>
    );
  }
  const lista = consulta.data?.dados ?? [];
  const { hoje: deHoje, outros } = separarPorHoje(lista);
  const feitas = deHoje.filter((r) => r.feita_hoje).length;

  const cartao = (r: Rotina, podeMarcar: boolean, i: number) => (
    <Animated.View key={r.id} entering={cascata(i)}>
    <CartaoRotina
      rotina={r}
      podeMarcar={podeMarcar}
      onAbrir={() => router.push(`/rotina/${r.id}`)}
      onAlternar={() => {
        setFalha(null);
        if (completaODia(lista, r)) comemorar();
        void alternar(r, hoje).catch(() => setFalha("Não foi possível marcar. Tente de novo."));
      }}
    />
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <Tela testID="tela-rotinas" estiloConteudo={{ paddingBottom: espacoAbas }}>
        <Cabecalho titulo="Rotinas" subtitulo={deHoje.length > 0 ? `${feitas} de ${deHoje.length} hoje` : undefined} />
        <View style={{ paddingHorizontal: 16, gap: 12 }}>
          <AvisoOffline />
          {!consulta.data && <Text accessibilityRole="alert" style={{ color: t.atrasada }}>Não foi possível carregar as rotinas.</Text>}
          {falha && <Text accessibilityRole="alert" style={{ color: t.atrasada }}>{falha}</Text>}
          {lista.length === 0 && consulta.data && <Text style={{ color: t.texto2 }}>Nenhuma rotina ainda. Crie uma ou comece de um modelo.</Text>}
          {deHoje.length > 0 && (
            <View testID="secao-hoje" style={{ gap: 10 }}>
              <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 17, fontWeight: "700" }}>Hoje</Text>
              {deHoje.map((r, i) => cartao(r, true, i))}
            </View>
          )}
          {outros.length > 0 && (
            <View testID="secao-outros" style={{ gap: 10 }}>
              <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 17, fontWeight: "700" }}>Outros dias</Text>
              {outros.map((r, i) => cartao(r, false, deHoje.length + i))}
            </View>
          )}
          <Button mode="contained-tonal" icon="lightbulb-on-outline" accessibilityLabel="Começar de um modelo" disabled={!online} onPress={() => router.push("/rotina/modelos")}>
            Começar de um modelo
          </Button>
        </View>
      </Tela>
      <Fab rotulo="Nova rotina" onPress={() => router.push("/rotina/nova")} desabilitado={!online} dica={online ? undefined : "Indisponível sem conexão"} />
      {confete}
    </View>
  );
}
