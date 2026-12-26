export function textoDoCodigo(codigo: string, mensagem = ""): string | null {
  if (codigo === "ciclo") return "Não dá para mover uma tarefa para dentro dela mesma.";
  if (codigo === "setor_arquivado") return "Este setor está arquivado.";
  if (codigo === "validacao" && mensagem) return mensagem;
  return null;
}
