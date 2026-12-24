import { describe, expect, it } from "vitest";
import { criarArmazenamentoWeb } from "./armazenamentoWeb";
import { abrirBanco, Cache } from "@dion/offline";

describe("armazenamentoWeb", () => {
  it("grava, lê e limpa a renovação; Cache.limparTudo não a apaga", async () => {
    const a = criarArmazenamentoWeb(`sessao-${crypto.randomUUID()}`);
    expect(await a.lerRenovacao()).toBeNull();
    await a.gravarRenovacao("r1");
    await new Cache(await abrirBanco()).limparTudo();
    expect(await a.lerRenovacao()).toBe("r1");
    await a.limpar();
    expect(await a.lerRenovacao()).toBeNull();
  });
});
