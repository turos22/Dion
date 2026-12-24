import { useEffect, useState } from "react";
import type { ItemFila } from "@dion/offline";
import { useDion } from "../contexto";
import { textoDoCodigo } from "../dados/tarefas";

function nomeDoItem(i: ItemFila): string {
  if (i.tipo === "criar_tarefa") {
    const nome = (i.corpo as { nome?: string } | null)?.nome;
    return nome ? `Criar tarefa: ${nome}` : "Criar tarefa";
  }
  return `Marcar ocorrência de ${i.alvo?.data ?? ""}`.trim();
}

function textoDoErro(i: ItemFila): string {
  const e = i.erro!;
  return textoDoCodigo(e.codigo, e.mensagem) ?? (e.mensagem || "Não foi possível enviar. Tente de novo ou descarte.");
}

export function PainelFila() {
  const { fila, sincronizarAgora } = useDion();
  const [itens, setItens] = useState<ItemFila[]>([]);
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    let ativo = true;
    const ler = () => void fila.listar().then((l) => ativo && setItens(l));
    ler();
    const cancelar = fila.aoMudar(ler);
    return () => {
      ativo = false;
      cancelar();
    };
  }, [fila]);

  if (itens.length === 0) return null;
  const comErro = itens.filter((i) => i.erro).length;
  const rotulo = comErro > 0 ? `${comErro} com erro` : `${itens.length} ${itens.length === 1 ? "pendente" : "pendentes"}`;

  return (
    <div className="painel-fila">
      <button type="button" className={comErro > 0 ? "painel-fila-botao erro" : "painel-fila-botao"} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
        {rotulo}
      </button>
      {aberto && (
        <ul className="painel-fila-lista">
          {itens.map((i) => (
            <li key={i.id}>
              <div>{nomeDoItem(i)}</div>
              {i.erro && <div className="painel-fila-erro">{textoDoErro(i)}</div>}
              <div className="painel-fila-acoes">
                {i.erro && (
                  <button type="button" onClick={() => void fila.reenviar(i.id).then(sincronizarAgora)}>
                    Tentar de novo
                  </button>
                )}
                <button type="button" onClick={() => void fila.descartar(i.id)}>
                  Descartar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
