import { alternarDia, DIAS } from "./dias";
import { limparRegra, type Regra } from "./formulario";

type Props = { valor: Regra | null; hoje: string; onMudar: (r: Regra | null) => void };

export function CamposRecorrencia({ valor, hoje, onMudar }: Props) {
  const mudar = (p: Partial<Regra>) => valor && onMudar(limparRegra({ ...valor, ...p }));
  const trocarFrequencia = (f: string) => {
    if (!f) return onMudar(null);
    const frequencia = f as Regra["frequencia"];
    const base = { intervalo: valor?.intervalo ?? 1, inicio: valor?.inicio ?? hoje, fim: valor?.fim, hora: valor?.hora, frequencia };
    const extra = frequencia === "semanal" ? { dias_semana: valor?.dias_semana ?? [Number(new Date(`${hoje}T12:00:00Z`).getUTCDay())] } : frequencia === "mensal" ? { dia_mes: valor?.dia_mes ?? Number(hoje.slice(8, 10)) } : {};
    onMudar(limparRegra({ ...base, ...extra }));
  };
  return (
    <fieldset className="grupo">
      <legend>Recorrência</legend>
      <label className="campo">
        Repetição
        <select value={valor?.frequencia ?? ""} onChange={(e) => trocarFrequencia(e.target.value)}>
          <option value="">Não repete</option>
          <option value="diaria">Diária</option>
          <option value="semanal">Semanal</option>
          <option value="mensal">Mensal</option>
        </select>
      </label>
      {valor && (
        <>
          <div className="linha-campos">
            <label className="campo">
              A cada
              <input type="number" min={1} value={valor.intervalo} onChange={(e) => mudar({ intervalo: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            {valor.frequencia === "mensal" && (
              <label className="campo">
                Dia do mês
                <input type="number" min={1} max={31} value={valor.dia_mes ?? ""} onChange={(e) => mudar({ dia_mes: Number(e.target.value) || undefined })} />
              </label>
            )}
            <label className="campo">
              Hora (opcional)
              <input type="time" value={valor.hora ?? ""} onChange={(e) => mudar({ hora: e.target.value || undefined })} />
            </label>
          </div>
          {valor.frequencia === "semanal" && (
            <div className="dias" role="group" aria-label="Dias da semana">
              {DIAS.map((nome, d) => (
                <label key={nome} className={valor.dias_semana?.includes(d) ? "dia sel" : "dia"}>
                  <input type="checkbox" aria-label={nome} checked={valor.dias_semana?.includes(d) ?? false} onChange={() => mudar({ dias_semana: alternarDia(valor.dias_semana ?? [], d) })} />
                  {nome[0]}
                </label>
              ))}
            </div>
          )}
          <div className="linha-campos">
            <label className="campo">
              Começa em
              <input type="date" value={valor.inicio} onChange={(e) => e.target.value && mudar({ inicio: e.target.value })} />
            </label>
            <label className="campo">
              Termina em (opcional)
              <input type="date" value={valor.fim ?? ""} onChange={(e) => mudar({ fim: e.target.value || undefined })} />
            </label>
          </div>
        </>
      )}
    </fieldset>
  );
}
