import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTema } from "../tema";
import { Cabecalho } from "./Cabecalho";

// Respiro entre a status bar (já descontada pelo safe-area) e o conteúdo.
export const RESPIRO_TOPO = 16;
// Folga entre o campo focado e o topo do teclado.
const FOLGA_TECLADO = 24;

type Props = {
  children: ReactNode;
  bordas?: Edge[];
  estiloConteudo?: StyleProp<ViewStyle>;
  testID?: string;
  titulo?: string;
} & Pick<ScrollViewProps, "refreshControl">;

// No Android (edge-to-edge) a janela não encolhe com o teclado e o KeyboardAvoidingView sobe pouco.
// Lá a Tela reserva a altura do teclado no fim do conteúdo e rola até o campo focado.
function useTecladoAndroid(rolagem: React.RefObject<ScrollViewInstance | null>, deslocamento: React.RefObject<number>) {
  const [altura, setAltura] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const mostrar = Keyboard.addListener("keyboardDidShow", (e) => {
      const alturaTeclado = e.endCoordinates.height;
      setAltura(alturaTeclado);
      const campo = TextInput.State.currentlyFocusedInput() as unknown as {
        measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
      } | null;
      campo?.measureInWindow?.((_x, y, _w, h) => {
        const limite = Dimensions.get("window").height - alturaTeclado - FOLGA_TECLADO;
        const excesso = y + h - limite;
        if (excesso > 0) rolagem.current?.scrollTo({ y: deslocamento.current + excesso, animated: true });
      });
    });
    const esconder = Keyboard.addListener("keyboardDidHide", () => setAltura(0));
    return () => {
      mostrar.remove();
      esconder.remove();
    };
  }, [rolagem, deslocamento]);
  return altura;
}

export function Tela({ children, bordas = ["top"], estiloConteudo, testID, refreshControl, titulo }: Props) {
  const t = useTema();
  const rolagem = useRef<ScrollViewInstance>(null);
  const deslocamento = useRef(0);
  const alturaTeclado = useTecladoAndroid(rolagem, deslocamento);
  const aoRolar = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    deslocamento.current = e.nativeEvent.contentOffset.y;
  };
  const ios = Platform.OS === "ios";
  return (
    <SafeAreaView edges={bordas} style={{ flex: 1, backgroundColor: t.fundo2 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={ios ? "padding" : undefined} enabled={ios}>
        <ScrollView
          ref={rolagem}
          testID={testID}
          style={{ backgroundColor: t.fundo2 }}
          contentContainerStyle={[{ flexGrow: 1, paddingTop: RESPIRO_TOPO }, estiloConteudo, alturaTeclado > 0 && { paddingBottom: alturaTeclado + FOLGA_TECLADO }]}
          keyboardShouldPersistTaps="handled"
          onScroll={aoRolar}
          scrollEventThrottle={32}
          refreshControl={refreshControl}
        >
          {titulo != null && <Cabecalho titulo={titulo} />}
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
