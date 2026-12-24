import { alternarDia, DIAS } from "./dias";
import type { Janela } from "./formulario";

export function CamposJanelas({ janelas, onMudar }: { janelas: Janela[]; onMudar: (j: Janela[]) => void }) {
  const mudar = (i: number, p: Partial<Janela>) => onMudar(janelas.map((j, k) => (k === i ? { ...j, ...p } : j)));
  return (
    <fieldset className="grupo">
      <legend>Janelas</legend>
      {janelas.length === 0 && <p className="meta">Sem janelas de horário.</p>}
      {janelas.map((j, i) => (
        <div key={i} className="janela">
          <div className="dias" role="group" aria-label={`Dias da janela ${i + 1}`}>
            {DIAS.map((nome, d) => (
              <label key={nome} className={j.dias_semana.includes(d) ? "dia sel" : "dia"}>
                <input type="checkbox" aria-label={nome} checked={j.dias_semana.includes(d)} onChange={() => mudar(i, { dias_semana: alternarDia(j.dias_semana, d) })} />
                {nome[0]}
              </label>
            ))}
          </div>
          <input type="time" aria-label={`Janela ${i + 1} das`} value={j.inicio} onChange={(e) => mudar(i, { inicio: e.target.value })} />
          <span className="meta">até</span>
          <input type="time" aria-label={`Janela ${i + 1} até`} value={j.fim} onChange={(e) => mudar(i, { fim: e.target.value })} />
          <button type="button" className="icone-botao" aria-label={`Remover janela ${i + 1}`} onClick={() => onMudar(janelas.filter((_, k) => k !== i))}>×</button>
        </div>
      ))}
      <button type="button" className="botao secundario" onClick={() => onMudar([...janelas, { dias_semana: [1, 2, 3, 4, 5], inicio: "09:00", fim: "18:00" }])}>
        Adicionar janela
      </button>
    </fieldset>
  );
}
