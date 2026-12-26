import { StyleSheet } from "react-native";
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
    await fireEvent.changeText(screen.getByLabelText("Data de início"), "30122026");
    expect(screen.getByDisplayValue("30/12/2026")).toBeTruthy();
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
    await waitFor(() => expect(screen.getByRole("radio", { name: "Sysop" }).props.accessibilityState).toMatchObject({ selected: true }));
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Sub");
    await fireEvent.press(await screen.findByRole("radio", { name: "Projeto" }));
    expect(screen.queryByText(/SYS-3/)).toBeNull();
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
    await fireEvent.changeText(screen.getByLabelText("Data de início"), "2026-12-30");
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    expect(await screen.findByText("Data inválida. Use dd/mm/aaaa.")).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"))).toBe(false);
  });

  const postDe = (chamadas: { metodo: string; url: string; corpo: string }[]) => {
    const p = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"));
    return p ? JSON.parse(p.corpo) : undefined;
  };

  it("ComHorarioNoFuso: 12/12/2026 10:00 com horário vira o instante de São Paulo", async () => {
    const chamadas = servidor({ "POST /tarefas": () => json(201, { id: "n1" }) });
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Reunião");
    expect(screen.getByText(/fica atrasada só depois do fim do dia/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Com horário" }));
    expect(screen.getByText(/fica atrasada depois da hora de fim/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Data de fim"), "12122026");
    await fireEvent.changeText(screen.getByLabelText("Hora de fim"), "1000");
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(postDe(chamadas)).toBeDefined());
    expect(postDe(chamadas)).toEqual({ nome: "Reunião", setor_id: "s1", dia_inteiro: false, fim: "2026-12-12T13:00:00.000Z" });
  });

  it("MetasNaCriacao: adicionar meta e criar manda metas com o item", async () => {
    const chamadas = servidor({ "POST /tarefas": () => json(201, { id: "n1" }) });
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Estudar");
    await fireEvent.changeText(screen.getByLabelText("Nova meta"), "Ler capítulo");
    await fireEvent.press(screen.getByRole("button", { name: "Adicionar meta" }));
    expect(screen.getByRole("checkbox", { name: "Ler capítulo" })).toBeTruthy();
    expect(screen.getByLabelText("Nova meta").props.value).toBe("");
    await fireEvent.press(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(postDe(chamadas)).toBeDefined());
    expect(postDe(chamadas)).toEqual({ nome: "Estudar", setor_id: "s1", metas: [{ texto: "Ler capítulo", feita: false }] });
  });

  it("PrioridadeColorida: urgente aparece na cor #DC2626", async () => {
    servidor();
    await abrir("/tarefa/nova");
    await fireEvent.press(await screen.findByRole("radio", { name: "Urgente" }));
    expect(screen.getByRole("radio", { name: "Urgente" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(StyleSheet.flatten(screen.getByTestId("prioridade-urgente-container").props.style)).toMatchObject({ backgroundColor: "#DC2626" });
  });

  it("ReflexaoRecolhida: Motivo só aparece depois de tocar em Reflexão", async () => {
    servidor();
    await abrir("/tarefa/nova");
    await screen.findByRole("radio", { name: "Activit" });
    expect(screen.queryByLabelText("Motivo")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Reflexão" }));
    expect(screen.getByLabelText("Motivo")).toBeTruthy();
    expect(screen.getByLabelText("Descrição").props.multiline).toBe(true);
  });

  it("MesmoFormulario: nova e edição renderizam o mesmo formulário", async () => {
    servidor();
    await abrir("/tarefa/nova");
    expect(await screen.findByTestId("formulario-tarefa")).toBeTruthy();
    await cleanup();
    servidor();
    await abrir("/tarefa/t1");
    expect(await screen.findByTestId("formulario-tarefa")).toBeTruthy();
  });
});
