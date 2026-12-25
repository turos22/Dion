export type Loja = "cache" | "fila";

export interface Armazem {
  ler<T>(loja: Loja, chave: string | number): Promise<T | undefined>;
  gravar(loja: Loja, chave: string | number, valor: unknown): Promise<void>;
  apagar(loja: Loja, chave: string | number): Promise<void>;
  listar<T>(loja: Loja): Promise<{ chave: string | number; valor: T }[]>;
  limpar(loja: Loja): Promise<void>;
  proximoId(loja: "fila"): Promise<number>;
}
