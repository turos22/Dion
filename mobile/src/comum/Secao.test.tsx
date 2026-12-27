import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { Secao } from "./Secao";

it("mostra título com contagem e recolhe ao tocar", async () => {
  await render(<Secao titulo="Hoje" contagem={2}><Text>filho</Text></Secao>);
  expect(screen.getByText("Hoje (2)")).toBeTruthy();
  expect(screen.getByText("filho")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Hoje, 2" }));
  expect(screen.queryByText("filho")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Hoje, 2" }));
  expect(screen.getByText("filho")).toBeTruthy();
});

it("estado expandido alterna a cada toque", async () => {
  await render(<Secao titulo="Rotinas" contagem={1} inicialAberta={false}><Text>filho</Text></Secao>);
  const botao = () => screen.getByRole("button", { name: "Rotinas, 1" });
  expect(botao().props.accessibilityState).toMatchObject({ expanded: false });
  expect(screen.queryByText("filho")).toBeNull();
  await fireEvent.press(botao());
  expect(botao().props.accessibilityState).toMatchObject({ expanded: true });
  expect(screen.getByText("filho")).toBeTruthy();
  await fireEvent.press(botao());
  expect(botao().props.accessibilityState).toMatchObject({ expanded: false });
});
