// Arraste horizontal no calendário: para a esquerda avança o mês, para a direita volta.
export const LIMIAR_ARRASTE = 50;

// O gesto é nosso só quando é claramente horizontal (não rouba a rolagem vertical).
export function ehArrasteHorizontal(dx: number, dy: number): boolean {
  return Math.abs(dx) > 15 && Math.abs(dx) > Math.abs(dy) * 1.5;
}

export function deltaDoArraste(dx: number, dy: number): -1 | 0 | 1 {
  if (!ehArrasteHorizontal(dx, dy) || Math.abs(dx) < LIMIAR_ARRASTE) return 0;
  return dx < 0 ? 1 : -1;
}
