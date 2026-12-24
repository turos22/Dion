const MS_DIA = 86_400_000;

export function diaNoFuso(iso: string, fuso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function utc(data: string): number {
  const [a, m, d] = data.split("-").map(Number) as [number, number, number];
  return Date.UTC(a, m - 1, d);
}

export function diasEntre(de: string, ate: string): number {
  return Math.round((utc(ate) - utc(de)) / MS_DIA);
}

export function textoVenceu(dias: number): string {
  if (dias <= 0) return "venceu hoje";
  return dias === 1 ? "venceu ontem" : `venceu há ${dias} dias`;
}

export function dataLonga(data: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(utc(data)));
}
