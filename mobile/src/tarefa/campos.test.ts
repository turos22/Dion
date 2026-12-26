import { deDataBr, entradaDe, formularioVazio, juntar, mascaraData, mascaraHora, paraDataBr } from "./campos";

describe("formulario", () => {
  it("máscara de data insere as barras e limita a 8 dígitos", () => {
    expect(mascaraData("1")).toBe("1");
    expect(mascaraData("121")).toBe("12/1");
    expect(mascaraData("12122026")).toBe("12/12/2026");
    expect(mascaraData("12/12/20261")).toBe("12/12/2026");
    expect(mascaraData("ab12")).toBe("12");
  });

  it("máscara de hora insere os dois pontos", () => {
    expect(mascaraHora("930")).toBe("93:0");
    expect(mascaraHora("0930")).toBe("09:30");
  });

  it("converte dd/mm/aaaa e volta", () => {
    expect(deDataBr("12/12/2026")).toBe("2026-12-12");
    expect(deDataBr("31/02/2026")).toBeNull();
    expect(deDataBr("2026-12-12")).toBeNull();
    expect(paraDataBr("2026-12-12")).toBe("12/12/2026");
    expect(paraDataBr("")).toBe("");
  });

  it("juntar aceita dd/mm/aaaa e devolve ISO local", () => {
    expect(juntar({ data: "12/12/2026", hora: "" }, true)).toEqual({ valor: "2026-12-12" });
    expect(juntar({ data: "12/12/2026", hora: "10:00" }, false)).toEqual({ valor: "2026-12-12T10:00" });
    expect(juntar({ data: "2026-12-12", hora: "" }, true)).toEqual({ erro: "Data inválida. Use dd/mm/aaaa." });
  });

  it("entradaDe: 12/12/2026 com horário vira o instante certo no fuso", () => {
    const f = { ...formularioVazio(), nome: "X", dia_inteiro: false, fim: "2026-12-12T10:00" };
    expect(entradaDe(f, "s1", "America/Sao_Paulo")).toEqual({ nome: "X", setor_id: "s1", dia_inteiro: false, fim: "2026-12-12T13:00:00.000Z" });
  });

  it("entradaDe: dia inteiro com uma data só usa ela no início e no fim; manda só o preenchido", () => {
    const f = { ...formularioVazio(), nome: "X", inicio: "2026-12-12", prioridade: "urgente" as const, metas: [{ texto: "a", feita: false }], lembrete: "15" };
    expect(entradaDe(f, "s1", "UTC")).toEqual({
      nome: "X", setor_id: "s1", prioridade: "urgente", metas: [{ texto: "a", feita: false }], lembrete_minutos_antes: 15,
      dia_inteiro: true, inicio_dia: "2026-12-12", fim_dia: "2026-12-12",
    });
    expect(entradaDe({ ...formularioVazio(), nome: " Y " }, "s1", "UTC")).toEqual({ nome: "Y", setor_id: "s1" });
  });

  it("entradaDe: destino do lembrete só vai com lembrete e quando não é o padrão", () => {
    const base = { ...formularioVazio(), nome: "X" };
    expect(entradaDe({ ...base, lembrete: "10", lembrete_destino: "google" }, "s1", "America/Sao_Paulo")).toMatchObject({ lembrete_minutos_antes: 10, lembrete_destino: "google" });
    expect(entradaDe({ ...base, lembrete: "", lembrete_destino: "google" }, "s1", "America/Sao_Paulo")).not.toHaveProperty("lembrete_destino");
    expect(entradaDe({ ...base, lembrete: "10" }, "s1", "America/Sao_Paulo")).not.toHaveProperty("lembrete_destino");
  });
});
