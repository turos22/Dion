import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConfigurarServidor } from "./ConfigurarServidor";

describe("ConfigurarServidor", () => {
  it("grava a URL e conclui", async () => {
    const gravar = vi.fn(async () => {});
    const concluido = vi.fn();
    render(<ConfigurarServidor gravar={gravar} aoConcluir={concluido} />);
    fireEvent.change(screen.getByLabelText("Endereço do servidor"), { target: { value: "https://dion.exemplo.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(concluido).toHaveBeenCalled());
    expect(gravar).toHaveBeenCalledWith("https://dion.exemplo.com");
  });

  it("mostra o erro do servidor Go", async () => {
    const gravar = vi.fn(async () => {
      throw new Error("use https://, ou http://localhost");
    });
    render(<ConfigurarServidor gravar={gravar} aoConcluir={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Endereço do servidor"), { target: { value: "http://x.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "use https://, ou http://localhost");
  });
});
