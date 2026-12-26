import { CLARO, ESCURO, temaPaper } from "./tema";

describe("temaPaper", () => {
  it("usa os tokens Bússola no claro e no escuro", () => {
    const claro = temaPaper(CLARO);
    expect(claro.dark).toBe(false);
    expect(claro.colors.primary).toBe(CLARO.primariaTexto);
    expect(claro.colors.background).toBe(CLARO.fundo2);
    const escuro = temaPaper(ESCURO);
    expect(escuro.dark).toBe(true);
    expect(escuro.colors.primary).toBe(ESCURO.primariaTexto);
    expect(escuro.colors.background).toBe(ESCURO.fundo2);
  });
});
