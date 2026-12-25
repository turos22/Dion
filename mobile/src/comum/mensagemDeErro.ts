// Igual a mensagemDeErro de web/src/comum/LayoutPublico.tsx.
export function mensagemDeErro(e: unknown, textos: Record<string, string> = {}): string {
  const codigo = (e as { codigo?: unknown } | null)?.codigo;
  if (typeof codigo === "string" && textos[codigo]) return textos[codigo];
  if (e instanceof TypeError) return "Sem conexão com o servidor. Tente de novo.";
  const msg = (e as { message?: unknown } | null)?.message;
  return typeof msg === "string" && msg && typeof codigo === "string" ? msg : "Algo deu errado. Tente de novo.";
}
