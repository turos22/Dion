import { describe, expect, it, vi } from "vitest";
import { ehDesktop, voltaGoogle } from "./desktop";
import { criarArmazenamentoDesktop } from "./armazenamentoDesktop";

describe("desktop", () => {
  it("ehDesktop reconhece as origens do webview Wails", () => {
    expect(ehDesktop({ protocol: "wails:", hostname: "localhost" })).toBe(true);
    expect(ehDesktop({ protocol: "http:", hostname: "wails.localhost" })).toBe(true);
    expect(ehDesktop({ protocol: "https:", hostname: "dion.exemplo.com" })).toBe(false);
    expect(ehDesktop({ protocol: "http:", hostname: "localhost" })).toBe(false);
  });

  it("armazenamentoDesktop chama o SessaoServico; vazio vira null", async () => {
    const guardado: { v: string } = { v: "" };
    const chamar = vi.fn(async (nome: string, ...args: unknown[]) => {
      if (nome === "main.SessaoServico.GravarRenovacao") guardado.v = args[0] as string;
      if (nome === "main.SessaoServico.Limpar") guardado.v = "";
      if (nome === "main.SessaoServico.LerRenovacao") return guardado.v;
      return undefined;
    });
    const a = criarArmazenamentoDesktop(chamar);
    expect(await a.lerRenovacao()).toBeNull();
    await a.gravarRenovacao("r1");
    expect(await a.lerRenovacao()).toBe("r1");
    await a.limpar();
    expect(await a.lerRenovacao()).toBeNull();
    expect(chamar).toHaveBeenCalledWith("main.SessaoServico.GravarRenovacao", "r1");
  });

  it("voltaGoogle usa a URL do servidor sem barra final", () => {
    expect(voltaGoogle("https://dion.exemplo.com/")).toBe("https://dion.exemplo.com/configuracoes");
    expect(voltaGoogle("")).toBe(`${window.location.origin}/configuracoes`);
  });
});
