import { useEffect } from "react";
import { Text, TextInput, View } from "react-native";
import { IconButton } from "react-native-paper";
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { REDUZIR } from "../comum/movimento";
import { useTema } from "../tema";
import { useDitado } from "./ditado";

const LINHA = 21;
const MAX_LINHAS = 5;

// Microfone pulsa enquanto escuta.
function Microfone({ escutando, aoTocar, desabilitado }: { escutando: boolean; aoTocar: () => void; desabilitado: boolean }) {
  const t = useTema();
  const escala = useSharedValue(1);
  useEffect(() => {
    if (escutando) {
      const c = { duration: 500, reduceMotion: REDUZIR };
      escala.value = withRepeat(withSequence(withTiming(1.15, c), withTiming(1, c)), -1, false, undefined, REDUZIR);
    } else {
      cancelAnimation(escala);
      escala.value = 1;
    }
  }, [escutando, escala]);
  const estilo = useAnimatedStyle(() => ({ transform: [{ scale: escala.value }] }));
  return (
    <Animated.View style={estilo}>
      <IconButton
        icon={escutando ? "microphone" : "microphone-outline"}
        iconColor={escutando ? t.sobrePrimaria : t.texto2}
        containerColor={escutando ? t.atrasada : undefined}
        mode={escutando ? "contained" : undefined}
        accessibilityLabel={escutando ? "Parar ditado" : "Ditar"}
        disabled={desabilitado}
        onPress={aoTocar}
        style={{ margin: 0 }}
      />
    </Animated.View>
  );
}

// Campo flutuante do Chat: texto que cresce até 5 linhas, microfone para ditar e enviar só com texto.
export function Pilula({
  texto,
  setTexto,
  enviando,
  aoEnviar,
  base,
}: {
  texto: string;
  setTexto: (t: string) => void;
  enviando: boolean;
  aoEnviar: () => void;
  base: number;
}) {
  const t = useTema();
  const ditado = useDitado(texto, setTexto);
  const vazio = texto.trim() === "";
  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: base, paddingTop: 6, gap: 6 }}>
      {ditado.aviso && (
        <Text accessibilityRole="alert" style={{ color: t.atrasada, fontSize: 13, paddingHorizontal: 12 }}>
          {ditado.aviso}
        </Text>
      )}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: 4,
          paddingLeft: 18,
          paddingRight: 6,
          paddingVertical: 6,
          borderRadius: 28,
          backgroundColor: t.fundo,
          borderWidth: 1,
          borderColor: t.divisoria,
          shadowColor: t.sombra,
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 4,
        }}
      >
        <TextInput
          placeholder={ditado.escutando ? "Ouvindo…" : "Mensagem"}
          placeholderTextColor={t.texto2}
          accessibilityLabel="Mensagem"
          multiline
          value={texto}
          onChangeText={setTexto}
          editable={!enviando}
          style={{ flex: 1, color: t.texto, fontSize: 15, lineHeight: LINHA, maxHeight: LINHA * MAX_LINHAS + 16, paddingVertical: 10 }}
        />
        <Microfone escutando={ditado.escutando} aoTocar={() => void ditado.alternar()} desabilitado={enviando} />
        <IconButton
          icon="send"
          mode="contained"
          containerColor={vazio || enviando ? t.divisoria : t.primaria}
          iconColor={vazio || enviando ? t.texto2 : t.sobrePrimaria}
          accessibilityLabel="Enviar"
          disabled={enviando || vazio}
          onPress={aoEnviar}
          style={{ margin: 0 }}
        />
      </View>
    </View>
  );
}
