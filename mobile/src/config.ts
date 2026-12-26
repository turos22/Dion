import { abrirArmazemSqlite, type ArmazemSqlite } from "./adaptadores/sqlite";

const CHAVE_URL = "config:url-servidor";
export const SERVIDOR_PADRAO = "https://dion.arthuroroscodev.online";
const HOSTS_DESENVOLVIMENTO = ["localhost", "127.0.0.1", "10.0.2.2"];

let padrao: Promise<ArmazemSqlite> | null = null;

export function armazemPadrao(): Promise<ArmazemSqlite> {
  padrao ??= abrirArmazemSqlite();
  return padrao;
}

export function __esquecerArmazem() {
  padrao = null;
}

// Sem `new URL`: o polyfill do React Native não implementa protocol/hostname.
export function validarUrlServidor(texto: string): string {
  const m = /^(https?):\/\/([A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\])(:\d{1,5})?(\/[^\s?#]*)?$/.exec(texto.trim());
  if (!m) throw new Error("Endereço inválido.");
  const [, protocolo, host, porta = "", caminho = ""] = m;
  if (protocolo === "http" && !HOSTS_DESENVOLVIMENTO.includes(host!.toLowerCase())) throw new Error("Use um endereço https://.");
  return `${protocolo}://${host!.toLowerCase()}${porta}${caminho}`.replace(/\/+$/, "");
}

export async function lerUrlServidor(armazem?: ArmazemSqlite): Promise<string> {
  return (await (armazem ?? (await armazemPadrao())).lerConfig<string>(CHAVE_URL)) ?? SERVIDOR_PADRAO;
}

export async function gravarUrlServidor(url: string, armazem?: ArmazemSqlite): Promise<string> {
  const valida = validarUrlServidor(url);
  await (armazem ?? (await armazemPadrao())).gravarConfig(CHAVE_URL, valida);
  return valida;
}
