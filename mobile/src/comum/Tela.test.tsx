import { render, screen } from "@testing-library/react-native";
import { Platform, Text } from "react-native";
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

  it("no Android usa behavior height", async () => {
    const os = Platform.OS;
    Platform.OS = "android";
    try {
      await render(<Tela><Text>x</Text></Tela>);
      expect(propsTeclado.at(-1)?.behavior).toBe("height");
    } finally {
      Platform.OS = os;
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
