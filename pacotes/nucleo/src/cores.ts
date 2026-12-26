export const PALETA = ["#1F4FE0", "#EA580C", "#0EA5A4", "#7C3AED", "#DB2777", "#65A30D"] as const;

export function corDoSetor(setor: { cor?: string | null }, indice: number): string {
  return setor.cor || PALETA[((indice % PALETA.length) + PALETA.length) % PALETA.length]!;
}

export function indicePorCriacao(setores: readonly { id: string }[] | undefined): (setorId: string) => number {
  return (setorId) => Math.max(0, setores?.findIndex((s) => s.id === setorId) ?? -1);
}
