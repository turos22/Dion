import { COR_PRIORIDADE, ROTULO_PRIORIDADE, type Prioridade as TipoPrioridade } from "@dion/nucleo";

export function Prioridade({ valor }: { valor: string }) {
  const p = valor as TipoPrioridade;
  const cor = COR_PRIORIDADE[p];
  if (!cor) return null;
  return <span className="pilula" style={{ background: cor }}>{ROTULO_PRIORIDADE[p]}</span>;
}
