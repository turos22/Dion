import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useEspacoAbas } from "./BarraAbas";

function Mostrar() {
  return <Text testID="espaco">{String(useEspacoAbas())}</Text>;
}

const metricas = (bottom: number) => ({ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom } });

describe("useEspacoAbas", () => {
  it("cresce com o inset inferior (barra de navegação de 3 botões)", async () => {
    await render(<SafeAreaProvider initialMetrics={metricas(0)}><Mostrar /></SafeAreaProvider>);
    const semInset = Number(screen.getByTestId("espaco").props.children);
    await render(<SafeAreaProvider initialMetrics={metricas(48)}><Mostrar /></SafeAreaProvider>);
    expect(Number(screen.getByTestId("espaco").props.children)).toBe(semInset + 48);
  });
});
