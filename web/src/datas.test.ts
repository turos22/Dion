import { describe, expect, it } from "vitest";
import { dataLonga, diaNoFuso, diasDesde, diasDoMes, diasEntre, formatarDiaLongo, hojeNoFuso, textoVenceu, instanteNoFuso, localNoFuso, diaMes } from "./datas";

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

describe("datas do calendário", () => {
  it("hojeNoFuso respeita o fuso mesmo com o navegador em UTC", () => {
    expect(hojeNoFuso("America/Sao_Paulo", new Date("2026-12-24T02:30:00Z"))).toBe("2026-12-23");
    expect(hojeNoFuso("UTC", new Date("2026-12-24T02:30:00Z"))).toBe("2026-12-24");
  });
  it("diasDoMes: grade de dezembro de 2026 começa na segunda 30/11", () => {
    const g = diasDoMes(2026, 12);
    expect(g[0]).toEqual({ data: "2026-11-30", doMes: false });
    expect(g[1]).toEqual({ data: "2026-12-01", doMes: true });
    expect(g.length % 7).toBe(0);
    expect(g[g.length - 1]!.data).toBe("2027-01-03");
  });
  it("diasDesde e formatarDiaLongo", () => {
    expect(diasDesde("2026-12-21", "2026-12-24")).toBe(3);
    expect(formatarDiaLongo("2026-12-24")).toBe("quinta, 24 de dezembro");
  });
});

describe("datas com hora no fuso", () => {
  it("converte hora local do fuso em instante e volta", () => {
    expect(instanteNoFuso("2026-12-24T23:30", "America/Sao_Paulo")).toBe("2026-12-25T02:30:00.000Z");
    expect(instanteNoFuso("2026-07-01T08:00", "Europe/Lisbon")).toBe("2026-07-01T07:00:00.000Z");
    expect(localNoFuso("2026-12-25T02:30:00Z", "America/Sao_Paulo")).toBe("2026-12-24T23:30");
    expect(diaMes("2026-12-25T02:30:00Z", "America/Sao_Paulo")).toBe("24/12");
  });
});
