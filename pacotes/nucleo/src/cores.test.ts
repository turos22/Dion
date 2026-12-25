import { describe, expect, it } from "vitest";
import { corDoSetor, indicePorCriacao, PALETA } from "./cores";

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

describe("indicePorCriacao", () => {
  it("devolve a posição do setor na lista e 0 quando ausente", () => {
    const indice = indicePorCriacao([{ id: "a" }, { id: "b" }]);
    expect(indice("b")).toBe(1);
    expect(indice("x")).toBe(0);
    expect(indicePorCriacao(undefined)("a")).toBe(0);
  });
});
