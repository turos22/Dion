import { agrupar, resumo, saudacao } from "./inicio";

describe("Início", () => {
  it("saudação pelo horário no fuso das preferências", () => {
    // 11:00Z = 08:00 em São Paulo, 11:00 em UTC
    const agora = new Date("2026-12-26T11:00:00Z");
    expect(saudacao("America/Sao_Paulo", "Arthur Orosco", agora)).toBe("Bom dia, Arthur");
    expect(saudacao("UTC", "Arthur", new Date("2026-12-26T13:00:00Z"))).toBe("Boa tarde, Arthur");
    expect(saudacao("UTC", "", new Date("2026-12-26T19:00:00Z"))).toBe("Boa noite");
    expect(saudacao("America/Sao_Paulo", undefined, new Date("2026-12-26T07:00:00Z"))).toBe("Boa noite");
  });

  it("resumo conta hoje e atrasadas no singular e plural", () => {
    expect(resumo(3, 1)).toBe("3 para hoje · 1 atrasada");
    expect(resumo(1, 2)).toBe("1 para hoje · 2 atrasadas");
    expect(resumo(0, 0)).toBe("Nada para hoje");
  });

  it("agrupa por área mantendo a ordem de chegada", () => {
    const i = (id: string, setor: string, codigo: string) => ({ tarefa_id: id, setor_id: setor, setor_nome: setor.toUpperCase(), codigo });
    const g = agrupar([i("1", "a", "ACT-1"), i("2", "b", "SYS-1"), i("3", "a", "ACT-2")]);
    expect(g.map((x) => [x.id, x.nome, x.prefixo, x.itens.map((y) => y.tarefa_id)])).toEqual([
      ["a", "A", "ACT", ["1", "3"]],
      ["b", "B", "SYS", ["2"]],
    ]);
  });
});
