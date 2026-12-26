import { act, render, screen } from "@testing-library/react-native";
import { Dimensions, Keyboard, Platform, ScrollView, Text, TextInput } from "react-native";
import { Tela } from "./Tela";

const propsTeclado: Record<string, unknown>[] = [];

jest.mock("react-native/Libraries/Components/Keyboard/KeyboardAvoidingView", () => {
  const { View } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (props: Record<string, unknown>) => {
      propsTeclado.push(props);
      return <View testID="evita-teclado" {...props} />;
    },
  };
});

describe("Tela", () => {
  it("dá respiro abaixo da status bar no topo do conteúdo", async () => {
    await render(<Tela testID="rolagem"><Text>x</Text></Tela>);
    const estilo = [screen.getByTestId("rolagem").props.contentContainerStyle].flat(3);
    expect(estilo.some((e: { paddingTop?: number } | undefined) => e?.paddingTop === 16)).toBe(true);
  });

  it("no Android reserva a altura do teclado e rola até o campo focado escondido", async () => {
    const os = Platform.OS;
    Platform.OS = "android";
    const ouvintes: Record<string, (e: unknown) => void> = {};
    const addListener = jest.spyOn(Keyboard, "addListener").mockImplementation(((evento: string, cb: (e: unknown) => void) => {
      ouvintes[evento] = cb;
      return { remove: jest.fn() };
    }) as never);
    jest.spyOn(Dimensions, "get").mockReturnValue({ width: 360, height: 800, scale: 1, fontScale: 1 });
    // Campo em y=600 com 60 de altura; teclado de 300 deixa visível só até 800-300-24=476.
    jest.spyOn(TextInput.State, "currentlyFocusedInput").mockReturnValue({
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 600, 300, 60),
    } as never);
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    try {
      await render(<Tela testID="rolagem"><Text>x</Text></Tela>);
      expect(propsTeclado.at(-1)?.enabled).toBe(false);
      await act(async () => ouvintes.keyboardDidShow!({ endCoordinates: { height: 300 } }));
      expect(scrollTo).toHaveBeenCalledWith({ y: 184, animated: true });
      const estilo = [screen.getByTestId("rolagem").props.contentContainerStyle].flat(3);
      expect(estilo.some((e: { paddingBottom?: number } | false) => e && e.paddingBottom === 324)).toBe(true);
    } finally {
      Platform.OS = os;
      jest.restoreAllMocks();
      addListener.mockRestore();
    }
  });

  it("envolve o conteúdo em KeyboardAvoidingView e ScrollView que mantém os toques", async () => {
    await render(
      <Tela testID="rolagem">
        <Text>conteúdo</Text>
      </Tela>,
    );
    expect(screen.getByText("conteúdo")).toBeTruthy();
    expect(screen.getByTestId("evita-teclado")).toBeTruthy();
    expect(screen.getByTestId("rolagem").props.keyboardShouldPersistTaps).toBe("handled");
  });
});
