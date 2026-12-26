import { ErroApi } from "@dion/api";

export function mensagem(e: unknown, padrao: string) {
  return e instanceof ErroApi && e.message ? e.message : padrao;
}
