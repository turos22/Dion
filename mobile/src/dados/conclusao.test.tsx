import { act, renderHook } from "@testing-library/react-native";
import type { Item } from "./emAberto";
import { SEGURAR_CHECK, useConclusao } from "./tarefas";

const mockDeps = {
  cliente: { POST: jest.fn(), PUT: jest.fn() },
  fila: { adicionar: jest.fn(), listar: jest.fn(async () => []), aoMudar: jest.fn(() => () => undefined) },
  rede: { online: jest.fn(() => true) },
  queryClient: { invalidateQueries: jest.fn() },
};
jest.mock("../contexto", () => ({ useDion: () => mockDeps }));

const item = (o: Partial<Item> = {}) => ({ tarefa_id: "t1", nome: "Tarefa", ocorrencia: null, ...o }) as Item;
const ok = () => Promise.resolve({ data: {}, response: new Response(null, { status: 200 }) });

// Deixa as promessas pendentes (resposta da API) andarem sem mexer no relógio.
async function escoar() {
  for (let i = 0; i < 10; i++) await act(async () => await Promise.resolve());
}

describe("useConclusao — ✓ visível antes de a linha sair", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockDeps.cliente.POST.mockImplementation(ok);
    mockDeps.cliente.PUT.mockImplementation(ok);
  });
  afterEach(() => jest.useRealTimers());

  it("concluir: chama a API na hora, marca e só atualiza as listas depois de segurar", async () => {
    const { result } = await renderHook(() => useConclusao());
    await act(async () => result.current.marcar(item(), "2026-12-24"));
    let fim: Promise<void> | undefined;
    await act(async () => {
      fim = result.current.confirmarMarcacao();
    });
    await escoar();
    expect(mockDeps.cliente.POST).toHaveBeenCalledTimes(1);
    expect(result.current.concluindo("t1")).toBe(true);
    expect(mockDeps.queryClient.invalidateQueries).not.toHaveBeenCalled();

    await act(async () => jest.advanceTimersByTime(SEGURAR_CHECK - 1));
    await escoar();
    expect(mockDeps.queryClient.invalidateQueries).not.toHaveBeenCalled();
    expect(result.current.concluindo("t1")).toBe(true);

    await act(async () => jest.advanceTimersByTime(1));
    await act(async () => await fim);
    expect(mockDeps.queryClient.invalidateQueries).toHaveBeenCalled();
    expect(result.current.concluindo("t1")).toBe(false);
  });

  it("ocorrência offline vai para a fila na hora e também segura o ✓", async () => {
    mockDeps.rede.online.mockReturnValue(false);
    const { result } = await renderHook(() => useConclusao());
    await act(async () => result.current.marcar(item({ ocorrencia: "pendente" }), "2026-12-24"));
    let fim: Promise<void> | undefined;
    await act(async () => {
      fim = result.current.confirmarMarcacao();
    });
    await escoar();
    expect(mockDeps.fila.adicionar).toHaveBeenCalledWith("marcar_ocorrencia", { estado: "feita" }, { tarefaId: "t1", data: "2026-12-24" });
    expect(result.current.concluindo("t1")).toBe(true);
    await act(async () => jest.advanceTimersByTime(SEGURAR_CHECK));
    await act(async () => await fim);
    expect(result.current.concluindo("t1")).toBe(false);
    mockDeps.rede.online.mockReturnValue(true);
  });

  it("falha da API solta o ✓ e mostra o erro", async () => {
    mockDeps.cliente.POST.mockImplementation(() => Promise.reject(new Error("x")));
    const { result } = await renderHook(() => useConclusao());
    await act(async () => result.current.marcar(item(), "2026-12-24"));
    await act(async () => {
      await result.current.confirmarMarcacao();
    });
    expect(result.current.concluindo("t1")).toBe(false);
    expect(result.current.falha).not.toBeNull();
  });
});
