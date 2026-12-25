import { QueryClient } from "@tanstack/react-query";

type Opcoes = { retry?: boolean | number };

let padrao: Opcoes = {};

// Só os testes mudam o padrão (jest.setup.ts); em produção valem as tentativas do TanStack.
export function definirOpcoesQueryClient(opcoes: Opcoes) {
  padrao = opcoes;
}

export function criarQueryClient(opcoes: Opcoes = padrao) {
  return new QueryClient({ defaultOptions: { queries: { networkMode: "always", ...opcoes } } });
}
