import { describe, expect, it } from "vitest";
import { corDoSetor, PALETA } from "./cores";

describe("corDoSetor", () => {
  it("sem cor usa a paleta pelo índice, ciclando", () => {
    expect(corDoSetor({}, 6)).toBe("#1F4FE0");
    expect(corDoSetor({ cor: null }, 1)).toBe("#EA580C");
    expect(PALETA).toEqual(["#1F4FE0", "#EA580C", "#0EA5A4", "#7C3AED", "#DB2777", "#65A30D"]);
  });

  it("com cor usa a do setor", () => {
    expect(corDoSetor({ cor: "#123456" }, 0)).toBe("#123456");
  });
});
