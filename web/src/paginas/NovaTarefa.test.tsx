import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { Cache } from "@dion/offline";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";
import { servidorTarefas, tarefaBase } from "../testes/servidorTarefas";

const abrir = (fetchFn: typeof fetch, banco?: Parameters<typeof montar>[3]) => {
  simularLargura(1200);
  return montar("/tarefas/nova", fetchFn, armazenamentoFalso("r0"), banco);
};

afterEach(() => vi.restoreAllMocks());

describe("NovaTarefa", () => {
  it("NovaTarefaOnlineIdempotente: o POST leva Idempotency-Key (UUID) e grava o último setor", async () => {
    const { fetchFn, chamadas } = servidorTarefas({ "POST /tarefas": () => resposta(201, tarefaBase({ id: "t9" })) });
    const { router, deps } = await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Comprar pão" } });
    await screen.findByRole("option", { name: "Pessoal" });
    fireEvent.change(screen.getByLabelText("Setor"), { target: { value: "s2" } });
    fireEvent.change(screen.getByLabelText("Data"), { target: { value: "2026-12-26" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/tarefas"))!;
    expect(post.headers.get("Idempotency-Key")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(JSON.parse(post.corpo)).toEqual({ nome: "Comprar pão", setor_id: "s2", dia_inteiro: true, inicio_dia: "2026-12-26", fim_dia: "2026-12-26" });
    expect((await deps.cache.ler("ultimo-setor"))?.valor).toBe("s2");
  });

  it("FalhaDeRedeReusaChave: POST com TypeError vai para a fila com a mesma Idempotency-Key", async () => {
    let chaveEnviada: string | null = null;
    const { fetchFn } = servidorTarefas({
      "POST /tarefas": (req) => {
        chaveEnviada = req.headers.get("Idempotency-Key");
        throw new TypeError("caiu");
      },
    });
    const { deps } = await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "X" } });
    await screen.findByRole("option", { name: "Activit" });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(async () => expect(await deps.fila.listar()).toHaveLength(1));
    expect(chaveEnviada).toBeTruthy();
    expect((await deps.fila.listar())[0]!.chave).toBe(chaveEnviada);
  });

  it("UltimoSetorArquivado: se o último setor não está entre os ativos, usa o primeiro ativo", async () => {
    const { fetchFn } = servidorTarefas();
    const { deps } = await abrir(fetchFn);
    await deps.cache.gravar("ultimo-setor", "s-arquivado");
    deps.queryClient.invalidateQueries({ queryKey: ["ultimo-setor"] });
    await screen.findByRole("option", { name: "Pessoal" });
    await waitFor(() => expect((screen.getByLabelText("Setor") as HTMLSelectElement).value).toBe("s1"));
    expect(screen.queryByRole("option", { name: "Último usado" })).toBeNull();
  });

  it("MaisDetalhes: cria e abre a página completa", async () => {
    const { fetchFn } = servidorTarefas({ "POST /tarefas": () => resposta(201, tarefaBase({ id: "t9" })) });
    const { router } = await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "X" } });
    await screen.findByRole("option", { name: "Activit" });
    fireEvent.click(screen.getByRole("button", { name: "Criar e ver mais detalhes" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/tarefas/t9"));
  });

  it("SetorArquivado: 422 setor_arquivado mostra a mensagem", async () => {
    const { fetchFn } = servidorTarefas({ "POST /tarefas": () => resposta(422, { codigo: "setor_arquivado", mensagem: "x" }) });
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "X" } });
    await screen.findByRole("option", { name: "Activit" });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Este setor está arquivado.");
  });

  it("NovaTarefaOffline: vai para a fila com o último setor, sem campo de pai, e aparece pendente no Início", async () => {
    const { fetchFn } = servidorTarefas();
    const { banco } = await abrir(fetchFn);
    await screen.findByRole("option", { name: "Activit" });
    expect(screen.getByLabelText("Pai (opcional)")).toBeTruthy();
    await waitFor(async () => expect(await new Cache(banco).ler("setores")).not.toBeNull());
    cleanup();
    const cache = new Cache(banco);
    await cache.gravar("ultimo-setor", "s2");
    await cache.gravar("hoje", { data: "2026-12-24", atrasadas: [], do_dia: [] });
    await cache.gravar("preferencias", { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    const { deps, router } = await abrir(semRede, banco);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Ligar pro banco" } });
    await waitFor(() => expect((screen.getByLabelText("Setor") as HTMLSelectElement).value).toBe("s2"));
    expect(screen.queryByLabelText("Pai (opcional)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Criar e ver mais detalhes" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    await waitFor(async () => expect(await deps.fila.listar()).toHaveLength(1));
    const [item] = await deps.fila.listar();
    expect(item!.tipo).toBe("criar_tarefa");
    expect(item!.corpo).toEqual({ nome: "Ligar pro banco", setor_id: "s2" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    const linha = (await screen.findByText("Ligar pro banco")).closest("li")!;
    expect(linha.textContent).toContain("pendente de envio");
  });
});
