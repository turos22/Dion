import { fireEvent, screen, waitFor } from "expo-router/testing-library";
import { abrir, servidor } from "../../testes/tarefas";

describe("BarraAbas", () => {
  it("tem 5 botões com ícone e rótulo visível, acessíveis pelos rótulos, e navega", async () => {
    servidor();
    const r = await abrir("/inicio");
    for (const rotulo of ["Início", "Calendário", "Rotinas", "Áreas", "Ajustes"]) {
      expect(await screen.findByRole("button", { name: rotulo })).toBeTruthy();
      expect(screen.getAllByText(rotulo).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("button", { name: "Início" }).props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    await fireEvent.press(screen.getByRole("button", { name: "Áreas" }));
    await waitFor(() => expect(r.getPathname()).toBe("/setores"));
  });
});
