// Igual a mensagemDeErro de web/src/comum/LayoutPublico.tsx, com mensagem de conexão própria do mobile.
const SEM_CONEXAO = "Não foi possível conectar ao servidor.";

function ehFalhaDeRede(e: unknown): boolean {
  if (e instanceof TypeError) return true;
  const o = e as { name?: unknown; message?: unknown; codigo?: unknown } | null;
  if (o?.codigo === "sessao_indisponivel") return true;
  if (o?.name === "TypeError") return true;
  return typeof o?.message === "string" && /network request failed|failed to fetch/i.test(o.message);
}

export function mensagemDeErro(e: unknown, textos: Record<string, string> = {}): string {
  const codigo = (e as { codigo?: unknown } | null)?.codigo;
  if (typeof codigo === "string" && textos[codigo]) return textos[codigo];
  if (ehFalhaDeRede(e)) return SEM_CONEXAO;
  const msg = (e as { message?: unknown } | null)?.message;
  return typeof msg === "string" && msg && typeof codigo === "string" ? msg : "Algo deu errado. Tente de novo.";
}
