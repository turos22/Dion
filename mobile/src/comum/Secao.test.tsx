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
