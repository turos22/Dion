import { describe, expect, it } from "vitest";
import { ErroApi } from "@dion/api";
import { mapearErro, mapearResposta } from "./fila";

describe("mapearResposta", () => {
  it("MapearResposta", () => {
    expect(mapearResposta(200, {})).toBe("ok");
    expect(mapearResposta(201, {})).toBe("ok");
    expect(mapearResposta(409, { codigo: "idempotencia_em_andamento" })).toBe("repetir");
    expect(mapearResposta(500, {})).toBe("repetir");
    expect(mapearResposta(503, { codigo: "sessao_indisponivel" })).toBe("repetir");
    expect(mapearResposta(422, { codigo: "setor_arquivado", mensagem: "arquivado" })).toEqual({
      erro: { codigo: "setor_arquivado", mensagem: "arquivado" },
    });
    expect(mapearResposta(409, { codigo: "outro" })).toEqual({
      erro: { codigo: "outro", mensagem: "" },
    });
    expect(mapearResposta(401, null)).toEqual({ erro: { codigo: "desconhecido", mensagem: "" } });
  });

  it("MapearRespostaTransitorios", () => {
    for (const status of [408, 425, 429]) expect(mapearResposta(status, {})).toBe("repetir");
  });

  it("MapearErro", () => {
    expect(mapearErro(new TypeError("Failed to fetch"))).toBe("repetir");
    expect(mapearErro(new ErroApi(503, "sessao_indisponivel", "m"))).toBe("repetir");
    expect(mapearErro(new ErroApi(422, "setor_arquivado", "m"))).toEqual({
      erro: { codigo: "setor_arquivado", mensagem: "m" },
    });
  });
});
