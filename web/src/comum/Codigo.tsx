export function Codigo({ codigo, cor }: { codigo: string; cor: string }) {
  return (
    <span className="codigo" style={{ background: cor }}>
      {codigo}
    </span>
  );
}
