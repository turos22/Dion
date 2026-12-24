import { useArvore, type NoArvore } from "../dados/setores";

function opcoes(nos: NoArvore[], excluir?: string, nivel = 0): { id: string; rotulo: string }[] {
  return nos.flatMap((n) =>
    n.tarefa.id === excluir
      ? []
      : [{ id: n.tarefa.id, rotulo: `${"  ".repeat(nivel)}${n.tarefa.codigo} · ${n.tarefa.nome}` }, ...opcoes(n.filhos, excluir, nivel + 1)],
  );
}

export function SeletorPai({ setorId, valor, onMudar, excluir, rotulo = "Pai (opcional)" }: {
  setorId: string; valor: string; onMudar: (v: string) => void; excluir?: string; rotulo?: string;
}) {
  const arvore = useArvore(setorId);
  return (
    <label className="campo">
      {rotulo}
      <select value={valor} onChange={(e) => onMudar(e.target.value)}>
        <option value="">Nenhum (raiz do setor)</option>
        {opcoes(arvore.data?.dados ?? [], excluir).map((o) => (
          <option key={o.id} value={o.id}>{o.rotulo}</option>
        ))}
      </select>
    </label>
  );
}
