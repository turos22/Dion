export function Secao({ titulo, contagem, variante, cor }: { titulo: string; contagem: number; variante?: "atrasada"; cor?: string }) {
  return (
    <div className={[variante === "atrasada" ? "secao atrasada" : "secao", cor ? "colorida" : ""].filter(Boolean).join(" ")} style={cor ? { color: cor } : undefined}>
      <h2>{titulo}</h2>
      <span className="n">{contagem}</span>
    </div>
  );
}
