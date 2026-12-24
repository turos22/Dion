import { useState } from "react";
import type { EntradaMeta } from "./formulario";

export function Metas({ metas, onMudar }: { metas: EntradaMeta[]; onMudar: (m: EntradaMeta[]) => void }) {
  const [nova, setNova] = useState("");
  const mudar = (i: number, p: Partial<EntradaMeta>) => onMudar(metas.map((m, k) => (k === i ? { ...m, ...p } : m)));
  const trocar = (i: number, j: number) => {
    const n = [...metas];
    [n[i], n[j]] = [n[j]!, n[i]!];
    onMudar(n);
  };
  const adicionar = () => {
    if (!nova.trim()) return;
    onMudar([...metas, { texto: nova.trim(), feita: false }]);
    setNova("");
  };
  const feitas = metas.filter((m) => m.feita).length;
  return (
    <fieldset className="grupo">
      <legend>Metas {metas.length > 0 && <span className="meta">{feitas}/{metas.length}</span>}</legend>
      <ul className="lista">
        {metas.map((m, i) => (
          <li key={m.id ?? `nova-${i}`} className="meta-item">
            <input type="checkbox" aria-label={`Feita: ${m.texto}`} checked={m.feita} onChange={(e) => mudar(i, { feita: e.target.checked })} />
            <input className="meta-texto" aria-label={`Meta ${i + 1}`} value={m.texto} onChange={(e) => mudar(i, { texto: e.target.value })} />
            <button type="button" className="icone-botao" aria-label={`Subir meta ${i + 1}`} disabled={i === 0} onClick={() => trocar(i, i - 1)}>↑</button>
            <button type="button" className="icone-botao" aria-label={`Descer meta ${i + 1}`} disabled={i === metas.length - 1} onClick={() => trocar(i, i + 1)}>↓</button>
            <button type="button" className="icone-botao" aria-label={`Remover meta ${i + 1}`} onClick={() => onMudar(metas.filter((_, k) => k !== i))}>×</button>
          </li>
        ))}
      </ul>
      <div className="meta-item">
        <input className="meta-texto" aria-label="Nova meta" placeholder="Nova meta" value={nova} onChange={(e) => setNova(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), adicionar())} />
        <button type="button" className="botao secundario" onClick={adicionar}>Adicionar meta</button>
      </div>
    </fieldset>
  );
}
