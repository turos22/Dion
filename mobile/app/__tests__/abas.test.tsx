import { fireEvent, screen, waitFor, within } from "expo-router/testing-library";
import { abrir, servidor } from "../../testes/tarefas";

describe("BarraAbas", () => {
  it("tem 6 botões só com ícone, acessíveis pelos rótulos, e navega", async () => {
    servidor();
    const r = await abrir("/inicio");
    for (const rotulo of ["Início", "Calendário", "Chat", "Rotinas", "Áreas", "Ajustes"]) {
      const botao = await screen.findByRole("button", { name: rotulo });
      expect(within(botao).queryByText(rotulo)).toBeNull();
    }
    expect(screen.getByRole("button", { name: "Início" }).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    await fireEvent.press(screen.getByRole("button", { name: "Áreas" }));
    await waitFor(() => expect(r.getPathname()).toBe("/setores"));
  });
});
