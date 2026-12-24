import { useEffect, useId, useRef } from "react";

type Props = { titulo: string; itens: string[]; onConfirmar: () => void; onCancelar: () => void };

export function Confirmacao({ titulo, itens, onConfirmar, onCancelar }: Props) {
  const id = useId();
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => cancelar.current?.focus(), []);
  return (
    <div className="confirmacao-fundo" onKeyDown={(e) => e.key === "Escape" && onCancelar()}>
      <div className="confirmacao" role="alertdialog" aria-modal="true" aria-labelledby={id}>
        <h2 id={id}>{titulo}</h2>
        {itens.length > 0 && (
          <ul>
            {itens.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        <div className="acoes">
          <button ref={cancelar} type="button" className="botao secundario" onClick={onCancelar}>
            Cancelar
          </button>
          <button type="button" className="botao" onClick={onConfirmar}>
            Confirmar
          </button>
        </div>
      </div>
    </div>
  );
}
