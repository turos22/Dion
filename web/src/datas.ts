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

function partesNoFuso(ms: number, fuso: string) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: fuso, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const v = (t: string) => p.find((x) => x.type === t)!.value;
  return { data: `${v("year")}-${v("month")}-${v("day")}`, hora: `${v("hour")}:${v("minute")}` };
}

export function localNoFuso(iso: string, fuso: string): string {
  const { data, hora } = partesNoFuso(new Date(iso).getTime(), fuso);
  return `${data}T${hora}`;
}

export function instanteNoFuso(local: string, fuso: string): string {
  const [data, hora = "00:00"] = local.split("T") as [string, string?];
  const [h, mi] = hora.split(":").map(Number) as [number, number];
  const alvo = utc(data) + (h * 60 + mi) * 60_000;
  let t = alvo;
  for (let i = 0; i < 2; i++) {
    const p = partesNoFuso(t, fuso);
    const [ph, pm] = p.hora.split(":").map(Number) as [number, number];
    t += alvo - (utc(p.data) + (ph * 60 + pm) * 60_000);
  }
  return new Date(t).toISOString();
}

export function diaMes(iso: string, fuso: string): string {
  const [, m, d] = diaNoFuso(iso, fuso).split("-");
  return `${d}/${m}`;
}
