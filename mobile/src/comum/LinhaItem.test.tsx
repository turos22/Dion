import { render, screen } from "@testing-library/react-native";
import { LinhaItem } from "./LinhaItem";

it("prioridade com rótulo legível", async () => {
  const item = { tarefa_id: "x", codigo: "A-1", nome: "N", caminho: [], setor_id: "s", setor_nome: "S", setor_cor: null, prioridade: "urgente", dia_inteiro: true, ocorrencia: null, progresso: 0 };
  await render(<LinhaItem item={item as never} cor="#000" meta="" pendente={false} offline={false} onMarcar={() => undefined} />);
  expect(screen.getByLabelText("Prioridade Urgente")).toBeTruthy();
});
