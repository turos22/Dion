import type { useConclusao } from "../dados/tarefas";
import { Confirmacao } from "./Confirmacao";

export function DialogosConclusao({ c }: { c: ReturnType<typeof useConclusao> }) {
  const m = c.aConfirmar;
  const recorrente = m != null && !m.atrasada && m.item.ocorrencia != null;
  return (
    <>
      {m && (
        <Confirmacao
          titulo={recorrente ? `Marcar ${m.item.nome} como feita?` : `Concluir ${m.item.nome}?`}
          itens={[]}
          onConfirmar={() => void c.confirmarMarcacao()}
          onCancelar={c.cancelarMarcacao}
        />
      )}
      {c.pedido && (
        <Confirmacao
          titulo={`Concluir ${c.pedido.item.nome} mesmo assim?`}
          itens={[`${c.pedido.quantidade} ${c.pedido.quantidade === 1 ? "subtarefa aberta" : "subtarefas abertas"}`]}
          onConfirmar={() => void c.confirmar()}
          onCancelar={c.cancelar}
        />
      )}
    </>
  );
}
