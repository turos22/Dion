export const PALETA = ["#1F4FE0", "#EA580C", "#0EA5A4", "#7C3AED", "#DB2777", "#65A30D"] as const;

export function corDoSetor(setor: { cor?: string | null }, indice: number): string {
  return setor.cor || PALETA[((indice % PALETA.length) + PALETA.length) % PALETA.length]!;
}

export function indicePorCriacao(setores: readonly { id: string }[] | undefined): (setorId: string) => number {
  return (setorId) => Math.max(0, setores?.findIndex((s) => s.id === setorId) ?? -1);
}

export type Prioridade = "baixa" | "media" | "alta" | "urgente";

export const COR_PRIORIDADE: Record<Prioridade, string> = {
  baixa: "#16A34A",
  media: "#1F4FE0",
  alta: "#EA580C",
  urgente: "#DC2626",
};

export const ROTULO_PRIORIDADE: Record<Prioridade, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

export const COR_SECAO = {
  atrasadas: "#DC2626",
  hoje: "#1F4FE0",
  emAberto: "#64748B",
} as const;
