import { QueryClient } from "@tanstack/react-query";

export function criarQueryClient(opcoes: { retry?: boolean | number } = {}) {
  return new QueryClient({ defaultOptions: { queries: { networkMode: "always", ...opcoes } } });
}
