export function saudacao(fuso: string, nome: string | undefined, agora: Date = new Date()): string {
  const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: fuso, hour: "2-digit", hourCycle: "h23" }).format(agora));
  const base = hora >= 5 && hora < 12 ? "Bom dia" : hora >= 12 && hora < 18 ? "Boa tarde" : "Boa noite";
  const primeiro = nome?.trim().split(/\s+/)[0];
  return primeiro ? `${base}, ${primeiro}` : base;
}

export function resumo(hoje: number, atrasadas: number): string {
  if (hoje === 0 && atrasadas === 0) return "Nada para hoje";
  const partes = [`${hoje} para hoje`];
  if (atrasadas > 0) partes.push(`${atrasadas} ${atrasadas === 1 ? "atrasada" : "atrasadas"}`);
  return partes.join(" · ");
}

type Agrupavel = { setor_id: string; setor_nome: string; codigo: string };

// Igual ao agrupar de web/src/paginas/Inicio.tsx.
export function agrupar<T extends Agrupavel>(itens: T[]): { id: string; nome: string; prefixo: string; itens: T[] }[] {
  const grupos = new Map<string, { id: string; nome: string; prefixo: string; itens: T[] }>();
  for (const i of itens) {
    const g = grupos.get(i.setor_id) ?? { id: i.setor_id, nome: i.setor_nome, prefixo: i.codigo.split("-")[0] ?? "", itens: [] };
    g.itens.push(i);
    grupos.set(i.setor_id, g);
  }
  return [...grupos.values()];
}
