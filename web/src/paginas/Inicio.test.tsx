import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { criarQueryClient } from "../dados/queryClient";
import { Sessao, criarCliente } from "@dion/api";
import { abrirArmazemIdb, Cache, Fila, RedeNavegador } from "@dion/offline";
import { DionProvider } from "../contexto";
import { rotas } from "../App";
import { armazenamentoFalso, resposta, simularLargura } from "../testes/montar";

const item = (o: Record<string, unknown>): Record<string, unknown> => ({
  tarefa_id: "t0", codigo: "ACT-1", nome: "Tarefa", caminho: [], setor_id: "s1", setor_nome: "Setor",
  setor_cor: null, prioridade: "media", dia_inteiro: true, hora: null, hora_fim: null,
  dia_do_prazo: true, atrasada: false, ocorrencia: null, progresso: 0, ...o,
});

const HOJE: { data: string; atrasadas: Record<string, unknown>[]; do_dia: Record<string, unknown>[] } = {
  data: "2026-12-24",
  atrasadas: [
    item({ tarefa_id: "a1", codigo: "ACT-41", nome: "Responder chamado", atrasada: true }),
    item({ tarefa_id: "a2", codigo: "FAC-9", nome: "Entregar lista", atrasada: true }),
  ],
  do_dia: [
    item({ tarefa_id: "d1", codigo: "ACT-42", nome: "Revisar migração", dia_inteiro: false, hora: "09:00", caminho: ["Paeeon Web"], progresso: 60 }),
    item({ tarefa_id: "d2", codigo: "SYS-7", nome: "Conferir cobrança", setor_cor: "#EA580C" }),
    item({ tarefa_id: "d3", codigo: "FAC-12", nome: "Rotina de estudo", ocorrencia: "pendente" }),
  ],
};
HOJE.atrasadas[0]!.fim = "2026-12-24T02:30:00Z";
HOJE.atrasadas[1]!.fim = "2026-12-21T15:00:00Z";

type Rota = (req: Request) => Response | Promise<Response>;

function servidor(rotas: Record<string, Rota> = {}) {
  const chamadas: { metodo: string; url: string; corpo: string }[] = [];
  const fetchFn = vi.fn(async (entrada: Request | string) => {
    const req = typeof entrada === "string" ? new Request(entrada) : entrada;
    const url = new URL(req.url);
    const chave = `${req.method} ${url.pathname.replace("/api/v1", "")}`;
    chamadas.push({ metodo: req.method, url: req.url, corpo: req.method === "GET" ? "" : await req.clone().text() });
    if (rotas[chave]) return rotas[chave](req);
    if (chave === "POST /auth/renovar" || chave.endsWith("/auth/renovar")) return resposta(200, { acesso: "a", renovacao: "r" });
    if (chave === "GET /hoje") return resposta(200, HOJE);
    if (chave === "GET /em-aberto") return resposta(200, [item({ tarefa_id: "e1", codigo: "ACT-5", nome: "Folha solta" })]);
    if (chave === "GET /preferencias") return resposta(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (chave === "GET /setores") return resposta(200, [{ id: "s1", nome: "Setor", prefixo: "ACT", cor: null }, { id: "s2", nome: "B", prefixo: "SYS", cor: null }]);
    return resposta(404, { codigo: "nao_encontrado", mensagem: "x" });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, chamadas };
}

async function montarInicio(fetchFn: typeof fetch, banco?: Awaited<ReturnType<typeof abrirArmazemIdb>>) {
  simularLargura(1200);
  const armazenamento = armazenamentoFalso("r0");
  const sessao = new Sessao(armazenamento, "/api/v1", fetchFn);
  const cliente = criarCliente(sessao, "http://teste/api/v1", fetchFn);
  const b = banco ?? (await abrirArmazemIdb(`teste-${crypto.randomUUID()}`));
  const deps = {
    sessao, cliente, cache: new Cache(b), fila: new Fila(b, async () => "ok" as const, () => crypto.randomUUID()),
    rede: new RedeNavegador(), queryClient: criarQueryClient({ retry: false }),
  };
  const router = createMemoryRouter(rotas, { initialEntries: ["/"] });
  render(
    <DionProvider deps={deps}>
      <RouterProvider router={router} />
    </DionProvider>,
  );
  return { deps, banco: b, router };
}

afterEach(() => vi.restoreAllMocks());

describe("Inicio", () => {
  it("SecaoAtrasadas: atrasadas antes de para hoje, com contagem e 'venceu ontem'", async () => {
    const { fetchFn, chamadas } = servidor();
    await montarInicio(fetchFn);
    const atrasadas = await screen.findByRole("heading", { name: "Atrasadas" });
    const paraHoje = screen.getByRole("heading", { name: "Para hoje" });
    expect(atrasadas.compareDocumentPosition(paraHoje) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(atrasadas.parentElement!.textContent).toContain("2");
    expect(paraHoje.parentElement!.textContent).toContain("3");
    const linha = (await screen.findByText("Responder chamado")).closest("li")!;
    expect(await within(linha).findByText("venceu ontem")).toBeTruthy();
    const outra = screen.getByText("Entregar lista").closest("li")!;
    expect(await within(outra).findByText("venceu há 3 dias")).toBeTruthy();
    const dia = screen.getByText("Revisar migração").closest("li")!;
    expect(dia.textContent).toContain("09:00");
    expect(dia.textContent).toContain("Paeeon Web");
    expect(within(dia).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("60");
    expect(screen.getByText("quinta-feira, 24 de dezembro")).toBeTruthy();
    expect(chamadas.some((c) => /\/tarefas\/\w+$/.test(c.url) && c.metodo === "GET")).toBe(false);
    expect(screen.getByRole("link", { name: "Nova tarefa" }).getAttribute("href")).toBe("/tarefas/nova");
  });

  it("OfflineLeCache: remount offline mostra os mesmos itens e o aviso", async () => {
    const { fetchFn } = servidor();
    const { banco } = await montarInicio(fetchFn);
    await screen.findByText("Revisar migração");
    await waitFor(async () => expect(await new Cache(banco).ler("hoje")).not.toBeNull());
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await montarInicio(semRede, banco);
    expect(await screen.findByText("Revisar migração")).toBeTruthy();
    expect(screen.getByText("Responder chamado")).toBeTruthy();
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });

  it("OcorrenciaOffline: offline, marcar recorrente entra na fila e fica pendente de envio", async () => {
    const { fetchFn } = servidor();
    const { banco } = await montarInicio(fetchFn);
    await screen.findByText("Rotina de estudo");
    await waitFor(async () => expect(await new Cache(banco).ler("hoje")).not.toBeNull());
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    const { deps } = await montarInicio(semRede, banco);
    const linha = (await screen.findByText("Rotina de estudo")).closest("li")!;
    fireEvent.click(within(linha).getByRole("button", { name: /marcar como feita/i }));
    await waitFor(async () => expect(await deps.fila.listar()).toHaveLength(1));
    const [f] = await deps.fila.listar();
    expect(f!.tipo).toBe("marcar_ocorrencia");
    expect(f!.alvo).toEqual({ tarefaId: "d3", data: "2026-12-24" });
    expect(f!.corpo).toEqual({ estado: "feita" });
    expect(await within(linha).findByText("pendente de envio")).toBeTruthy();
  });

  it("ConcluirComFilhos: 409 filhos_abertos pede confirmação e repete com confirmar=true", async () => {
    let n = 0;
    const { fetchFn, chamadas } = servidor({
      "POST /tarefas/d2/concluir": (req) => {
        n++;
        if (new URL(req.url).searchParams.get("confirmar") === "true") return resposta(200, { id: "d2" });
        return resposta(409, { codigo: "filhos_abertos", mensagem: "x", detalhes: { quantidade: 2 } });
      },
    });
    await montarInicio(fetchFn);
    const linha = (await screen.findByText("Conferir cobrança")).closest("li")!;
    fireEvent.click(within(linha).getByRole("button", { name: /concluir/i }));
    expect(await screen.findByText("2 subtarefas abertas")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(n).toBe(2));
    const posts = chamadas.filter((c) => c.metodo === "POST" && c.url.includes("/concluir"));
    expect(posts[1]!.url).toContain("confirmar=true");
  });

  it("OfflineAoVivo: evento offline em página viva, remount com QueryClient vazio mostra cache e horário", async () => {
    const { fetchFn } = servidor();
    const { deps, router } = await montarInicio(fetchFn);
    await screen.findByText("Revisar migração");
    await waitFor(async () => expect(await deps.cache.ler("hoje")).not.toBeNull());
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    await act(() => router.navigate("/calendario"));
    deps.queryClient.clear();
    await act(() => router.navigate("/"));
    expect(await screen.findByText("Revisar migração")).toBeTruthy();
    expect(screen.getByText(/Dados salvos às \d{2}:\d{2}/)).toBeTruthy();
  });

  it("ErroServidorNaoViraCache: 500 com cache gravado mostra erro, não dados velhos", async () => {
    const { fetchFn } = servidor();
    const { deps, banco } = await montarInicio(fetchFn);
    await screen.findByText("Revisar migração");
    await waitFor(async () => expect(await deps.cache.ler("hoje")).not.toBeNull());
    cleanup();
    const quebrado = vi.fn(async () => resposta(500, { codigo: "interno", mensagem: "x" })) as unknown as typeof fetch;
    await montarInicio(quebrado, banco);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Revisar migração")).toBeNull();
  });

  it("AtrasadaSempreConclui: atrasada nunca manda ocorrência, mesmo vinda com ocorrencia", async () => {
    HOJE.atrasadas[0]!.ocorrencia = "pendente";
    let putVisto = false;
    let concluiu = false;
    const { fetchFn } = servidor({
      "PUT /tarefas/a1/ocorrencias/2026-12-24": () => ((putVisto = true), resposta(204)),
      "POST /tarefas/a1/concluir": () => ((concluiu = true), resposta(200, { id: "a1" })),
    });
    try {
      await montarInicio(fetchFn);
      const linha = (await screen.findByText("Responder chamado")).closest("li")!;
      fireEvent.click(within(linha).getByRole("button", { name: /concluir/i }));
      await waitFor(() => expect(concluiu).toBe(true));
      expect(putVisto).toBe(false);
    } finally {
      HOJE.atrasadas[0]!.ocorrencia = null;
    }
  });
});

describe("Inicio fuso", () => {
  it("usa o fuso das preferências em cache, não o do navegador, quando /preferencias falha por rede", async () => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: "UTC" };
    });
    const { fetchFn } = servidor();
    const { banco } = await montarInicio(fetchFn);
    await screen.findByText("Revisar migração");
    await waitFor(async () => expect(await new Cache(banco).ler("preferencias")).not.toBeNull());
    cleanup();
    const { fetchFn: base } = servidor();
    const prefsFora = vi.fn(async (entrada: Request | string) => {
      const req = typeof entrada === "string" ? new Request(entrada) : entrada;
      if (new URL(req.url).pathname.endsWith("/preferencias")) throw new TypeError("rede");
      return (base as unknown as (r: Request | string) => Promise<Response>)(entrada);
    }) as unknown as typeof fetch;
    await montarInicio(prefsFora, banco);
    const linha = (await screen.findByText("Responder chamado")).closest("li")!;
    expect(await within(linha).findByText("venceu ontem")).toBeTruthy();
  });

  it("PilulaDePrioridade: a linha mostra a prioridade na cor certa", async () => {
    const { fetchFn } = servidor({
      "GET /hoje": () => resposta(200, { data: "2026-12-24", atrasadas: [], do_dia: [item({ tarefa_id: "u1", codigo: "ACT-50", nome: "Urgência", prioridade: "urgente" })] }),
    });
    await montarInicio(fetchFn);
    const linha = (await screen.findByText("Urgência")).closest("li")!;
    const pilula = within(linha).getByText("Urgente");
    expect(pilula.style.background).toBe("rgb(220, 38, 38)");
  });

  it("AgrupaPorArea: Para hoje e Atrasadas têm um cabeçalho por área, com as cores das seções", async () => {
    const { fetchFn } = servidor({
      "GET /hoje": () => resposta(200, {
        data: "2026-12-24",
        atrasadas: [item({ tarefa_id: "a1", codigo: "ACT-1", nome: "Velha", atrasada: true, setor_id: "s1", setor_nome: "Activit" })],
        do_dia: [
          item({ tarefa_id: "d1", codigo: "ACT-2", nome: "Hoje A", setor_id: "s1", setor_nome: "Activit" }),
          item({ tarefa_id: "d2", codigo: "SYS-3", nome: "Hoje B", setor_id: "s2", setor_nome: "Sistema" }),
          item({ tarefa_id: "d3", codigo: "ACT-4", nome: "Hoje C", setor_id: "s1", setor_nome: "Activit" }),
        ],
      }),
    });
    await montarInicio(fetchFn);
    await screen.findByText("Hoje A");
    const grupos = screen.getAllByRole("group").map((g) => g.getAttribute("aria-label"));
    expect(grupos).toEqual(["Atrasadas: Activit", "Para hoje: Activit", "Para hoje: Sistema"]);
    const doGrupo = within(screen.getByRole("group", { name: "Para hoje: Activit" }));
    expect(doGrupo.getByText("Hoje A")).toBeTruthy();
    expect(doGrupo.getByText("Hoje C")).toBeTruthy();
    expect(doGrupo.queryByText("Hoje B")).toBeNull();
    expect(screen.getByRole("heading", { name: "Atrasadas" }).parentElement!.style.color).toBe("rgb(220, 38, 38)");
    expect(screen.getByRole("heading", { name: "Para hoje" }).parentElement!.style.color).toBe("rgb(31, 79, 224)");
  });
});
