import { cleanup, fireEvent, screen, waitFor } from "expo-router/testing-library";
import { Cache } from "@dion/offline";
import { armazemPadrao } from "../../src/config";
import { abrir, cacheGravado, esperarFila, itensDaFila, json, semRede, servidor } from "../../testes/tarefas";

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe("Nova tarefa", () => {
  it("NovaOfflineFila: offline, criar vai direto para a fila com dia inteiro e sem pai", async () => {
    servidor();
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    await cacheGravado("setores-todos");
    await cleanup();
    semRede();
    await abrir("/tarefa/nova");
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Comprar pão");
    await fireEvent.press(await screen.findByRole("radio", { name: "Sysop" }));
    await fireEvent.changeText(screen.getByLabelText("Data (AAAA-MM-DD)"), "2026-12-30");
    expect(screen.queryByText("Tarefa pai")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    const [item] = await esperarFila(1);
    expect(item!.tipo).toBe("criar_tarefa");
    expect(item!.corpo).toEqual({ nome: "Comprar pão", setor_id: "s2", dia_inteiro: true, inicio_dia: "2026-12-30", fim_dia: "2026-12-30" });
  });

  it("FalhaDeRedeReusaChave: POST online com erro de rede vai para a fila com a mesma Idempotency-Key", async () => {
    const chamadas = servidor({ "POST /tarefas": () => Promise.reject(new TypeError("caiu")) });
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Ligar");
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    const [item] = await esperarFila(1);
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"));
    expect(post?.chave).toBeTruthy();
    expect(item!.chave).toBe(post!.chave);
    expect(item!.corpo).toEqual({ nome: "Ligar", setor_id: "s1" });
  });

  it("SetorPadraoUltimo: usa o último setor se ativo e envia o pai escolhido online", async () => {
    await new Cache(await armazemPadrao()).gravar("ultimo-setor", "s2");
    const chamadas = servidor({
      "GET /setores/s2/arvore": () => json(200, [{ tarefa: { id: "p1", codigo: "SYS-3", nome: "Projeto", tem_filhos: false }, filhos: [] }]),
      "POST /tarefas": () => json(201, { id: "n1" }),
    });
    await abrir("/tarefa/nova");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Sysop" }).props.accessibilityState).toMatchObject({ checked: true }));
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Sub");
    await fireEvent.press(await screen.findByRole("radio", { name: "SYS-3 Projeto" }));
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"))).toBe(true));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"))!;
    expect(JSON.parse(post.corpo)).toEqual({ nome: "Sub", setor_id: "s2", pai_id: "p1" });
    expect(await itensDaFila()).toHaveLength(0);
  });

  it("DataInvalida: data fora do formato mostra erro e não envia", async () => {
    const chamadas = servidor();
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    await fireEvent.changeText(screen.getByLabelText("Nome"), "X");
    await fireEvent.changeText(screen.getByLabelText("Data (AAAA-MM-DD)"), "30/12/2026");
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    expect(await screen.findByText("Data inválida. Use AAAA-MM-DD.")).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"))).toBe(false);
  });
});
