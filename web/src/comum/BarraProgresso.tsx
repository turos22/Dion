export function BarraProgresso({ valor }: { valor: number }) {
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <div className="barra" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <b style={{ width: `${v}%` }} />
    </div>
  );
}
