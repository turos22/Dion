import { useSyncExternalStore } from "react";

export type EstadoPermissao = "desconhecida" | "concedida" | "negada";

let permissao: EstadoPermissao = "desconhecida";
const ouvintes = new Set<() => void>();

export function definirPermissao(p: EstadoPermissao) {
  if (p === permissao) return;
  permissao = p;
  ouvintes.forEach((f) => f());
}

export function estadoPermissao(): EstadoPermissao {
  return permissao;
}

export function aoMudarPermissao(f: () => void): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

export function usePermissaoNegada(): boolean {
  return useSyncExternalStore(aoMudarPermissao, () => permissao === "negada");
}
