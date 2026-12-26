import { criarQueryClient, definirOpcoesQueryClient } from "./queryClient";

describe("criarQueryClient", () => {
  afterEach(() => definirOpcoesQueryClient({ retry: false }));

  it("sem opções mantém as tentativas padrão do TanStack", () => {
    definirOpcoesQueryClient({});
    const q = criarQueryClient();
    expect(q.getDefaultOptions().queries?.retry).toBeUndefined();
    expect(q.getDefaultOptions().queries?.networkMode).toBe("always");
  });

  it("retry explícito vale", () => {
    expect(criarQueryClient({ retry: false }).getDefaultOptions().queries?.retry).toBe(false);
  });

  it("os testes rodam com retry desligado por padrão", () => {
    expect(criarQueryClient().getDefaultOptions().queries?.retry).toBe(false);
  });
});
