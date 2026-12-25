import { diaMes } from "@dion/nucleo";
import type { Periodo } from "../dados/tarefas";
import type { Formulario } from "./formulario";

type Props = { form: Formulario; temFilhos: boolean; periodoEfetivo: Periodo; fuso: string; onMudar: (p: Partial<Formulario>) => void };

export function CamposDatas({ form, temFilhos, periodoEfetivo, fuso, onMudar }: Props) {
  const calculado = temFilhos && !form.datas_fixas;
  const tipo = form.dia_inteiro ? "date" : "datetime-local";
  const trocarModo = (diaInteiro: boolean) => {
    const conv = (v: string) => (!v ? "" : diaInteiro ? v.slice(0, 10) : `${v}T09:00`);
    onMudar({ dia_inteiro: diaInteiro, inicio: conv(form.inicio), fim: conv(form.fim) });
  };
  const efetivo = [periodoEfetivo.inicio, periodoEfetivo.fim].map((d) => (d ? diaMes(d, fuso) : "…")).join(" – ");
  return (
    <fieldset className="grupo">
      <legend>Datas</legend>
      {temFilhos && (
        <label className="campo">
          Datas fixas
          <select value={form.datas_fixas ? "fixas" : "calculadas"} onChange={(e) => onMudar({ datas_fixas: e.target.value === "fixas" })}>
            <option value="fixas">Período definido por você</option>
            <option value="calculadas">Calculado pelas subtarefas</option>
          </select>
        </label>
      )}
      {calculado ? (
        <p className="meta">Período efetivo: {efetivo}</p>
      ) : (
        <>
          <label className="opcao">
            <input type="checkbox" checked={form.dia_inteiro} onChange={(e) => trocarModo(e.target.checked)} />
            Dia inteiro
          </label>
          <div className="linha-campos">
            <label className="campo">
              Início
              <input type={tipo} value={form.inicio} onChange={(e) => onMudar({ inicio: e.target.value })} />
            </label>
            <label className="campo">
              Fim
              <input type={tipo} value={form.fim} onChange={(e) => onMudar({ fim: e.target.value })} />
            </label>
          </div>
        </>
      )}
    </fieldset>
  );
}
