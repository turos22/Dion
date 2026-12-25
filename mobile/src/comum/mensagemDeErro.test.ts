import { mensagemDeErro } from "./mensagemDeErro";
import { ErroApi } from "@dion/api";

const SEM_CONEXAO = "Não foi possível conectar ao servidor.";

describe("mensagemDeErro (mobile)", () => {
  it("TypeError de fetch vira mensagem de conexão", () => {
    expect(mensagemDeErro(new TypeError("Network request failed"))).toBe(SEM_CONEXAO);
  });
  it("erro de rede de outro realm (só name/message) vira mensagem de conexão", () => {
    expect(mensagemDeErro({ name: "TypeError", message: "Network request failed" })).toBe(SEM_CONEXAO);
    expect(mensagemDeErro(new Error("Network request failed"))).toBe(SEM_CONEXAO);
  });
  it("503 sessao_indisponivel vira mensagem de conexão", () => {
    expect(mensagemDeErro(new ErroApi(503, "sessao_indisponivel", "x"))).toBe(SEM_CONEXAO);
  });
  it("texto específico do código tem prioridade", () => {
    expect(mensagemDeErro(new ErroApi(401, "nao_autenticado", "x"), { nao_autenticado: "Senha errada." })).toBe("Senha errada.");
  });
  it("erro desconhecido segue genérico", () => {
    expect(mensagemDeErro(new Error("boom"))).toBe("Algo deu errado. Tente de novo.");
  });
});
