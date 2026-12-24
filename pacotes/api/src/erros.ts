export class ErroApi extends Error {
  status: number;
  codigo: string;
  detalhes?: unknown;

  constructor(status: number, codigo: string, mensagem: string, detalhes?: unknown) {
    super(mensagem);
    this.name = "ErroApi";
    this.status = status;
    this.codigo = codigo;
    this.detalhes = detalhes;
  }
}

export function exigir<T>(r: { data?: T; error?: unknown; response: Response }): T {
  if (r.response.ok && r.error === undefined) return r.data as T;
  const corpo = (r.error ?? {}) as { codigo?: string; mensagem?: string; detalhes?: unknown };
  throw new ErroApi(
    r.response.status,
    corpo.codigo ?? "desconhecido",
    corpo.mensagem ?? r.response.statusText,
    corpo.detalhes,
  );
}
