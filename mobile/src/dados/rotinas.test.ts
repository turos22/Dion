import { alternarNaLista, separarPorHoje, type Rotina } from "./rotinas";

const r = (o: Partial<Rotina>): Rotina => ({
  id: "r1", nome: "Água", icone: "cup-water", cor: null, frase: "", dias_semana: [0, 1, 2, 3, 4, 5, 6], horarios: [],
  ativa: true, ordem: 1, sequencia: 2, feita_hoje: false, prevista_hoje: true, ...o,
});

describe("alternarNaLista", () => {
  it("marca e soma na sequência quando prevista hoje", () => {
    expect(alternarNaLista([r({})], "r1")[0]).toMatchObject({ feita_hoje: true, sequencia: 3 });
    expect(alternarNaLista([r({ feita_hoje: true, sequencia: 3 })], "r1")[0]).toMatchObject({ feita_hoje: false, sequencia: 2 });
  });
  it("fora do dia previsto não mexe na sequência", () => {
    expect(alternarNaLista([r({ prevista_hoje: false })], "r1")[0]).toMatchObject({ feita_hoje: true, sequencia: 2 });
  });
  it("só altera a rotina pedida", () => {
    const l = alternarNaLista([r({}), r({ id: "r2" })], "r2");
    expect(l.map((x) => x.feita_hoje)).toEqual([false, true]);
  });
});

describe("separarPorHoje", () => {
  it("Hoje tem as ativas previstas; Outros dias o resto das ativas; inativas no fim de Outros", () => {
    const s = separarPorHoje([r({ id: "a" }), r({ id: "b", prevista_hoje: false }), r({ id: "c", ativa: false })]);
    expect(s.hoje.map((x) => x.id)).toEqual(["a"]);
    expect(s.outros.map((x) => x.id)).toEqual(["b", "c"]);
  });
});
