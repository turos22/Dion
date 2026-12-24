import type { Formulario } from "./formulario";

const CAMPOS = [["motivo", "Motivo"], ["como", "Como"], ["porque", "Porque"]] as const;

export function Reflexao({ form, onMudar }: { form: Formulario; onMudar: (p: Partial<Formulario>) => void }) {
  return (
    <fieldset className="grupo reflexao">
      <legend>Reflexão</legend>
      {CAMPOS.map(([k, rotulo]) => (
        <label key={k} className="campo">
          {rotulo}
          <textarea rows={2} value={form[k]} onChange={(e) => onMudar({ [k]: e.target.value })} />
        </label>
      ))}
    </fieldset>
  );
}
