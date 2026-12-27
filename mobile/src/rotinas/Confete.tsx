import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { DURACAO_COMEMORACAO, REDUZIR, useMovimentoReduzido, vibrarSucesso } from "../comum/movimento";

const CORES = ["#EA580C", "#1F4FE0", "#0EA5A4", "#F59E0B", "#DB2777", "#16A34A"];
const PARTICULAS = 28;

type Particula = { dx: number; dy: number; giro: number; cor: string; largura: number; atraso: number };

function sortear(largura: number): Particula[] {
  return Array.from({ length: PARTICULAS }, (_, i) => ({
    dx: (Math.random() - 0.5) * largura * 0.9,
    dy: -(120 + Math.random() * 220),
    giro: (Math.random() - 0.5) * 720,
    cor: CORES[i % CORES.length]!,
    largura: 6 + Math.random() * 4,
    atraso: Math.random() * 0.15,
  }));
}

function Peca({ p, origemX, origemY }: { p: Particula; origemX: number; origemY: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: DURACAO_COMEMORACAO, easing: Easing.linear, reduceMotion: REDUZIR });
  }, [t]);
  const estilo = useAnimatedStyle(() => {
    const k = Math.max(0, (t.value - p.atraso) / (1 - p.atraso));
    // Sobe em leque e cai com "gravidade": parábola em y.
    const y = p.dy * k * 2 - p.dy * k * k * 1.6;
    return {
      opacity: k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25,
      transform: [{ translateX: p.dx * k }, { translateY: -y }, { rotate: `${p.giro * k}deg` }],
    };
  });
  return <Animated.View style={[{ position: "absolute", left: origemX, top: origemY, width: p.largura, height: p.largura * 1.6, borderRadius: 2, backgroundColor: p.cor }, estilo]} />;
}

// Chuva curta de confete (~1,2 s) em Views animadas, sem bloquear toques.
export function Confete({ onFim }: { onFim: () => void }) {
  const { width, height } = useWindowDimensions();
  const pecas = useMemo(() => sortear(width), [width]);
  useEffect(() => {
    const id = setTimeout(onFim, DURACAO_COMEMORACAO);
    return () => clearTimeout(id);
  }, [onFim]);
  return (
    <View testID="confete" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pecas.map((p, i) => (
        <Peca key={i} p={p} origemX={width / 2} origemY={height * 0.55} />
      ))}
    </View>
  );
}

// Fechou o dia de rotinas: vibração de sucesso sempre; confete só sem "reduzir movimento".
export function useComemoracao() {
  const reduzido = useMovimentoReduzido();
  const [vez, setVez] = useState(0);
  const comemorar = useCallback(() => {
    vibrarSucesso();
    if (!reduzido) setVez((v) => v + 1);
  }, [reduzido]);
  const fim = useCallback(() => setVez(0), []);
  const confete = vez > 0 ? <Confete key={vez} onFim={fim} /> : null;
  return { comemorar, confete };
}
