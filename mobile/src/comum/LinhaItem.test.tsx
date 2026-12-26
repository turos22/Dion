import { render, screen } from "@testing-library/react-native";
import { LinhaItem } from "./LinhaItem";

const base = { tarefa_id: "x", codigo: "A-1", nome: "N", caminho: [], setor_id: "s", setor_nome: "S", setor_cor: null, prioridade: "urgente", dia_inteiro: true, ocorrencia: null, progresso: 0 };
const props = { cor: "#000", meta: "", pendente: false, offline: false, onMarcar: () => undefined };

it("prioridade com rótulo legível", async () => {
  await render(<LinhaItem item={base as never} {...props} />);
  expect(screen.getByLabelText("Prioridade Urgente")).toBeTruthy();
});

it("não mostra o código da tarefa", async () => {
  await render(<LinhaItem item={base as never} {...props} />);
  expect(screen.queryByText("A-1")).toBeNull();
});

it("bandeira só para alta e urgente", async () => {
  await render(<LinhaItem item={{ ...base, prioridade: "baixa" } as never} {...props} />);
  expect(screen.queryByLabelText("Prioridade Baixa")).toBeNull();
});

it("mostra o contador de subtarefas quando informado", async () => {
  await render(<LinhaItem item={base as never} {...props} subtarefas={{ feitas: 1, total: 3 }} />);
  expect(screen.getByText("⊑ 1/3")).toBeTruthy();
});
