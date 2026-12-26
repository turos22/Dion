import { describe, expect, it } from "vitest";
import { diferenca, type Formulario } from "./edicao";

const base: Formulario = {
  nome: "A", descricao: "", prioridade: "media", origem_id: "", categoria_ids: [], lembrete: "", lembrete_destino: "app",
  motivo: "", como: "", porque: "", dia_inteiro: true, datas_fixas: false, inicio: "", fim: "",
  recorrencia: null, janelas: [], metas: [],
};

describe("diferenca", () => {
  it("sem mudança devolve objeto vazio", () => {
    expect(diferenca(base, { ...base }, "America/Sao_Paulo")).toEqual({});
  });

  it("campos simples e limpeza de lembrete", () => {
    const e = diferenca({ ...base, lembrete: "10" }, { ...base, nome: "B", lembrete: "" }, "America/Sao_Paulo");
    expect(e).toEqual({ nome: "B", limpar: ["lembrete_minutos_antes"] });
  });

  it("destino do lembrete só vai quando muda", () => {
    expect(diferenca(base, { ...base, lembrete: "10", lembrete_destino: "ambos" }, "America/Sao_Paulo")).toEqual({ lembrete_minutos_antes: 10, lembrete_destino: "ambos" });
  });

  it("início com hora é convertido do fuso para instante", () => {
    const orig = { ...base, dia_inteiro: false };
    const e = diferenca(orig, { ...orig, inicio: "2026-12-24T09:00" }, "America/Sao_Paulo");
    expect(e).toEqual({ inicio: "2026-12-24T12:00:00.000Z" });
  });
});
