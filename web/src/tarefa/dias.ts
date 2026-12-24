export const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

export function alternarDia(dias: number[], d: number): number[] {
  return dias.includes(d) ? dias.filter((x) => x !== d) : [...dias, d].sort((a, b) => a - b);
}
