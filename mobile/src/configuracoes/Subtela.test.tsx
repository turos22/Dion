import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { PaperProvider } from "react-native-paper";
import { Subtela } from "./Subtela";

const mockRoteador = { canGoBack: jest.fn(), back: jest.fn(), replace: jest.fn() };
jest.mock("expo-router", () => ({ useRouter: () => mockRoteador }));

beforeEach(() => jest.clearAllMocks());

async function tocarVoltar() {
  await render(
    <PaperProvider>
      <Subtela titulo="Senha" testID="t"><Text>x</Text></Subtela>
    </PaperProvider>,
  );
  await fireEvent.press(screen.getByLabelText("Voltar"));
}

describe("Subtela", () => {
  it("volta pelo histórico quando há", async () => {
    mockRoteador.canGoBack.mockReturnValue(true);
    await tocarVoltar();
    expect(mockRoteador.back).toHaveBeenCalled();
    expect(mockRoteador.replace).not.toHaveBeenCalled();
  });

  it("sem histórico vai para /configuracoes", async () => {
    mockRoteador.canGoBack.mockReturnValue(false);
    await tocarVoltar();
    expect(mockRoteador.replace).toHaveBeenCalledWith("/configuracoes");
  });
});
