export function Secao({ titulo, contagem, variante }: { titulo: string; contagem: number; variante?: "atrasada" }) {
  return (
    <div className={variante === "atrasada" ? "secao atrasada" : "secao"}>
      <h2>{titulo}</h2>
      <span className="n">{contagem}</span>
    </div>
  );
}
