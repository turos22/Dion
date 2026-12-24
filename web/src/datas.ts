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

export function hojeNoFuso(fuso: string, agora: Date = new Date()): string {
  return diaNoFuso(agora.toISOString(), fuso);
}

export function diasDesde(data: string, hoje: string): number {
  return diasEntre(data, hoje);
}

export function formatarDiaLongo(data: string): string {
  return dataLonga(data).replace("-feira", "");
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function diasDoMes(ano: number, mes: number): { data: string; doMes: boolean }[] {
  const primeiro = Date.UTC(ano, mes - 1, 1);
  const ultimo = Date.UTC(ano, mes, 0);
  const recuo = (new Date(primeiro).getUTCDay() + 6) % 7;
  const avanco = (7 - ((new Date(ultimo).getUTCDay() + 6) % 7) - 1) % 7;
  const dias: { data: string; doMes: boolean }[] = [];
  for (let t = primeiro - recuo * MS_DIA; t <= ultimo + avanco * MS_DIA; t += MS_DIA) {
    dias.push({ data: iso(t), doMes: t >= primeiro && t <= ultimo });
  }
  return dias;
}
