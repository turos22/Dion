import { BarraProgresso } from "./BarraProgresso";
import { Codigo } from "./Codigo";
import { Prioridade } from "./Prioridade";
import type { Item } from "../dados/emAberto";

export function LinhaItem({
  item, cor, meta, atrasada, pendente, offline, onMarcar,
}: {
  item: Item; cor: string; meta: string; atrasada?: boolean; pendente: boolean; offline: boolean; onMarcar: () => void;
}) {
  const recorrente = !atrasada && item.ocorrencia != null;
  const feita = recorrente && item.ocorrencia === "feita";
  const bloqueado = pendente || feita || (offline && !recorrente);
  const rotulo = recorrente ? `Marcar como feita: ${item.nome}` : `Concluir ${item.nome}`;
  const dica = offline && !recorrente ? "Indisponível sem conexão" : undefined;
  return (
    <li className="linha">
      <button type="button" className={atrasada ? "chk atrasada" : "chk"} aria-label={rotulo} title={dica} disabled={bloqueado} onClick={onMarcar}>
        {(feita || pendente) && "✓"}
      </button>
      <div className="linha-corpo">
        <div>{item.nome}</div>
        <div className="linha-meta">
          <Codigo codigo={item.codigo} cor={cor} />
          <Prioridade valor={item.prioridade} />
          {meta && <span className={atrasada ? "atrmeta" : "meta"}>{meta}</span>}
          {pendente && <span className="meta pendente">pendente de envio</span>}
        </div>
        {item.progresso > 0 && <BarraProgresso valor={item.progresso} />}
      </div>
    </li>
  );
}
