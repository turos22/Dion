import { describe, expect, it } from "vitest";
import { dataLonga, diaNoFuso, diasEntre, textoVenceu } from "./datas";

describe("datas", () => {
  it("diaNoFuso usa o fuso informado", () => {
    expect(diaNoFuso("2026-12-24T02:30:00Z", "America/Sao_Paulo")).toBe("2026-12-23");
    expect(diaNoFuso("2026-12-24T02:30:00Z", "UTC")).toBe("2026-12-24");
  });
  it("diasEntre conta dias de calendário", () => {
    expect(diasEntre("2026-12-21", "2026-12-24")).toBe(3);
    expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
  });
  it("textoVenceu", () => {
    expect(textoVenceu(0)).toBe("venceu hoje");
    expect(textoVenceu(1)).toBe("venceu ontem");
    expect(textoVenceu(3)).toBe("venceu há 3 dias");
  });
  it("dataLonga em pt-BR", () => {
    expect(dataLonga("2026-12-24")).toBe("quinta-feira, 24 de dezembro");
  });
});
