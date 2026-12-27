import { useEffect, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { RAIO, sombraCartao, useTema } from "../tema";
import type { Rotina } from "../dados/rotinas";
import { iconeDe } from "./catalogo";
import { CheckAnimado } from "../comum/CheckAnimado";
import { REDUZIR, vibrarLeve } from "../comum/movimento";

export function CirculoMarcar({ rotina, onAlternar }: { rotina: Rotina; onAlternar: () => void }) {
  const t = useTema();
  const cor = rotina.cor ?? t.primaria;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`Marcar ${rotina.nome}`}
      accessibilityState={{ checked: rotina.feita_hoje }}
      onPress={() => {
        vibrarLeve();
        onAlternar();
      }}
      hitSlop={8}
      style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
    >
      <CheckAnimado marcado={rotina.feita_hoje} cor={cor} tamanho={32} />
    </Pressable>
  );
}

export function IconeRotina({ rotina, tamanho = 44 }: { rotina: Pick<Rotina, "icone" | "cor">; tamanho?: number }) {
  const t = useTema();
  return (
    <View style={{ width: tamanho, height: tamanho, borderRadius: tamanho / 2, backgroundColor: rotina.cor ?? t.primaria, alignItems: "center", justifyContent: "center" }}>
      <MaterialCommunityIcons name={iconeDe(rotina.icone)} size={tamanho * 0.55} color="#FFFFFF" />
    </View>
  );
}

// Foguinho da sequência: pulsa (1 → 1,3 → 1, com mola) quando a sequência aumenta.
function Foguinho({ sequencia, cor }: { sequencia: number; cor: string }) {
  const escala = useSharedValue(1);
  const anterior = useRef(sequencia);
  useEffect(() => {
    if (sequencia > anterior.current) {
      const mola = { damping: 9, stiffness: 260, reduceMotion: REDUZIR };
      escala.value = withSequence(withSpring(1.3, mola), withSpring(1, mola));
    }
    anterior.current = sequencia;
  }, [sequencia, escala]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  return (
    <Animated.View style={estilo}>
      <MaterialCommunityIcons name="fire" size={18} color={cor} />
    </Animated.View>
  );
}

export function CartaoRotina({ rotina, onAbrir, onAlternar, podeMarcar }: { rotina: Rotina; onAbrir: () => void; onAlternar: () => void; podeMarcar: boolean }) {
  const t = useTema();
  return (
    <View
      testID={`rotina-${rotina.id}`}
      style={[{ flexDirection: "row", alignItems: "center", gap: 12, padding: 12, backgroundColor: t.fundo, borderRadius: RAIO, opacity: rotina.ativa ? 1 : 0.55 }, sombraCartao(t)]}
    >
      <IconeRotina rotina={rotina} />
      <Pressable accessibilityRole="link" accessibilityLabel={`Editar ${rotina.nome}`} onPress={onAbrir} style={{ flex: 1, minHeight: 44, justifyContent: "center", gap: 2 }}>
        <Text style={{ color: t.texto, fontSize: 15, fontWeight: "700" }}>{rotina.nome}</Text>
        {rotina.horarios.length > 0 && <Text style={{ color: t.texto2, fontSize: 12 }}>{rotina.horarios.join(" · ")}</Text>}
      </Pressable>
      <View accessible accessibilityLabel={`Sequência de ${rotina.sequencia} ${rotina.sequencia === 1 ? "dia" : "dias"}`} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
        <Foguinho sequencia={rotina.sequencia} cor={rotina.sequencia > 0 ? "#EA580C" : t.texto2} />
        <Text style={{ color: t.texto2, fontSize: 13, fontWeight: "600" }}>{rotina.sequencia}</Text>
      </View>
      {podeMarcar && <CirculoMarcar rotina={rotina} onAlternar={onAlternar} />}
    </View>
  );
}
