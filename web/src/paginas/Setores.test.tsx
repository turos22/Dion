import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Cache } from "@dion/offline";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";

const tarefa = (o: Record<string, unknown>) => ({
  id: "t0", codigo: "ACT-1", setor_id: "s1", nome: "Tarefa", descricao: "", prioridade: "media", categoria_ids: [],
  motivo: "", como: "", porque: "", dia_inteiro: true, datas_fixas: false, janelas: [], metas: [], estado: "aberta",
  periodo_efetivo: {}, progresso: 0, tem_filhos: false, criada_em: "2026-12-01T00:00:00Z", alterada_em: "2026-12-01T00:00:00Z", ...o,
});

const ARVORE = [
  {
    tarefa: tarefa({ id: "t1", codigo: "ACT-30", nome: "Migração Paeeon Web", progresso: 45, tem_filhos: true, periodo_efetivo: { inicio: "2026-12-01T12:00:00Z", fim: "2099-01-01T02:30:00Z" } }),
    filhos: [
      {
        tarefa: tarefa({ id: "t2", codigo: "ACT-42", nome: "Tela de agenda", progresso: 60, tem_filhos: true }),
        filhos: [{ tarefa: tarefa({ id: "t3", codigo: "ACT-44", nome: "Botão de salvar", periodo_efetivo: { fim: "2020-01-01T12:00:00Z" } }), filhos: [] }],
      },
      { tarefa: tarefa({ id: "t4", codigo: "ACT-43", nome: "Tela de prontuário" }), filhos: [] },
    ],
  },
];

type Rota = (req: Request) => Response | Promise<Response>;

function servidor(rotas: Record<string, Rota> = {}, setores: unknown[] = [
  { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, arquivado: false },
  { id: "s2", nome: "Antigo", prefixo: "ANT", cor: null, arquivado: true },
]) {
  const chamadas: { metodo: string; url: string; corpo: string }[] = [];
  const fetchFn = vi.fn(async (entrada: Request | string) => {
    const req = typeof entrada === "string" ? new Request(entrada) : entrada;
    const url = new URL(req.url);
    const chave = `${req.method} ${url.pathname.replace("/api/v1", "")}`;
    chamadas.push({ metodo: req.method, url: req.url, corpo: req.method === "GET" ? "" : await req.clone().text() });
    if (rotas[chave]) return rotas[chave](req);
    if (chave.endsWith("/auth/renovar")) return resposta(200, { acesso: "a", renovacao: "r" });
    if (chave === "GET /setores") return resposta(200, setores);
    if (chave === "GET /setores/s1/arvore") return resposta(200, ARVORE);
    if (chave === "GET /preferencias") return resposta(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (chave === "GET /em-aberto") return resposta(200, []);
    return resposta(404, { codigo: "nao_encontrado", mensagem: "x" });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, chamadas };
}

const abrir = (caminho: string, fetchFn: typeof fetch, banco?: Parameters<typeof montar>[3]) => {
  simularLargura(1200);
  return montar(caminho, fetchFn, armazenamentoFalso("r0"), banco);
};

afterEach(() => vi.restoreAllMocks());

describe("Setores", () => {
  it("ArvoreIndentada: 3 níveis têm 3 profundidades e o progresso do pai aparece", async () => {
    const { fetchFn } = servidor();
    await abrir("/setores/s1", fetchFn);
    const raiz = await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ });
    const meio = screen.getByRole("treeitem", { name: /Tela de agenda/ });
    const folha = screen.getByRole("treeitem", { name: /Botão de salvar/ });
    expect([raiz, meio, folha].map((e) => e.getAttribute("aria-level"))).toEqual(["1", "2", "3"]);
    expect(within(raiz).getAllByRole("progressbar")[0]!.getAttribute("aria-valuenow")).toBe("45");
    expect(within(raiz).getByText(/2 subtarefas/)).toBeTruthy();
    expect(within(raiz).getByText(/01\/12 – 31\/12/)).toBeTruthy();
  });

  it("DataNoFusoDasPreferencias: fim às 02:30Z aparece no dia 31, não no 01/01", async () => {
    const { fetchFn } = servidor();
    await abrir("/setores/s1", fetchFn);
    const raiz = await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ });
    expect(within(raiz).queryByText(/01\/01/)).toBeNull();
  });

  it("RecolheEExpande: recolher esconde os filhos e expandir os traz de volta", async () => {
    const { fetchFn } = servidor();
    await abrir("/setores/s1", fetchFn);
    await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ });
    expect(screen.getByRole("treeitem", { name: /Tela de agenda/ })).toBeTruthy();
    const alternar = screen.getByRole("button", { name: "Recolher Migração Paeeon Web" });
    fireEvent.click(alternar);
    expect(screen.queryByRole("treeitem", { name: /Tela de agenda/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Expandir Migração Paeeon Web" }));
    expect(screen.getByRole("treeitem", { name: /Tela de agenda/ })).toBeTruthy();
  });

  it("NomeAbreTarefa: tocar no nome navega para /tarefas/:id", async () => {
    const { fetchFn } = servidor();
    const { router } = await abrir("/setores/s1", fetchFn);
    fireEvent.click(await screen.findByRole("link", { name: "Tela de agenda" }));
    expect(router.state.location.pathname).toBe("/tarefas/t2");
  });

  it("CriarSetorDuplicado: 409 duplicado mostra a mensagem em pt-BR", async () => {
    const { fetchFn } = servidor({ "POST /setores": () => resposta(409, { codigo: "duplicado", mensagem: "x" }) });
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Outro" } });
    fireEvent.change(screen.getByLabelText("Prefixo"), { target: { value: "ACT" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar área" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Já existe uma área com esse prefixo.");
  });

  it("CriarSetor: envia nome, prefixo e cor e recarrega a lista", async () => {
    let n = 0;
    const { fetchFn, chamadas } = servidor({ "POST /setores": () => resposta(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: "#EA580C", arquivado: false }) });
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    n = chamadas.filter((c) => c.metodo === "GET" && new URL(c.url).pathname.endsWith("/setores")).length;
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Novo" } });
    fireEvent.change(screen.getByLabelText("Prefixo"), { target: { value: "nov" } });
    fireEvent.click(screen.getByRole("radio", { name: "Cor #EA580C" }));
    fireEvent.click(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(chamadas.filter((c) => c.metodo === "GET" && new URL(c.url).pathname.endsWith("/setores")).length).toBeGreaterThan(n));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/setores"))!;
    expect(JSON.parse(post.corpo)).toEqual({ nome: "Novo", prefixo: "NOV", cor: "#EA580C" });
  });

  it("ValidacaoDoServidor: erro validacao mostra a mensagem do servidor", async () => {
    const { fetchFn } = servidor({ "POST /setores": () => resposta(400, { codigo: "validacao", mensagem: "prefixo inválido" }) });
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "X" } });
    fireEvent.change(screen.getByLabelText("Prefixo"), { target: { value: "AB" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar área" }));
    expect((await screen.findByRole("alert")).textContent).toBe("prefixo inválido");
  });

  it("ArquivadosRecolhidos: arquivado só aparece ao expandir 'Arquivados'", async () => {
    const { fetchFn } = servidor();
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    expect(screen.queryByText("Antigo")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Arquivados \(1\)/ }));
    expect(screen.getByText("Antigo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desarquivar Antigo" })).toBeTruthy();
  });

  it("ArquivarSetor: POST em /arquivar", async () => {
    const { fetchFn, chamadas } = servidor({ "POST /setores/s1/arquivar": () => resposta(204) });
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    fireEvent.click(screen.getByRole("button", { name: "Arquivar Activit" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/setores/s1/arquivar"))).toBe(true));
  });

  it("ContagemDoCache: 'N abertas · M atrasadas' vem da árvore em cache", async () => {
    const { fetchFn } = servidor();
    const { banco } = await abrir("/setores/s1", fetchFn);
    await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ });
    await waitFor(async () => expect(await new Cache(banco).ler("arvore:s1")).not.toBeNull());
    cleanup();
    const outro = servidor();
    await abrir("/setores", outro.fetchFn, banco);
    expect(await screen.findByText("2 abertas · 1 atrasada")).toBeTruthy();
  });

  it("ArvoreOffline: depois de uma visita, a árvore vem do cache e a edição fica desabilitada", async () => {
    const { fetchFn } = servidor();
    const { banco } = await abrir("/setores/s1", fetchFn);
    await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ });
    await waitFor(async () => expect(await new Cache(banco).ler("arvore:s1")).not.toBeNull());
    await waitFor(async () => expect(await new Cache(banco).ler("setores-todos")).not.toBeNull());
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await abrir("/setores/s1", semRede, banco);
    expect(await screen.findByRole("treeitem", { name: /Migração Paeeon Web/ })).toBeTruthy();
    const botao = screen.getByRole("button", { name: "Arquivar área" }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });

  it("ListaOffline: criar e arquivar ficam desabilitados", async () => {
    const { fetchFn } = servidor();
    const { banco } = await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    await waitFor(async () => expect(await new Cache(banco).ler("setores-todos")).not.toBeNull());
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await abrir("/setores", semRede, banco);
    await screen.findByText("Activit");
    expect((screen.getByRole("button", { name: "Nova área" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Arquivar Activit" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("EmAberto: lista as tarefas em aberto", async () => {
    const item = { tarefa_id: "e1", codigo: "ACT-5", nome: "Folha solta", caminho: [], setor_id: "s1", setor_nome: "Activit", setor_cor: null, prioridade: "media", dia_inteiro: true, dia_do_prazo: true, atrasada: false, progresso: 0 };
    const { fetchFn } = servidor({ "GET /em-aberto": () => resposta(200, [item]) });
    await abrir("/setores", fetchFn);
    fireEvent.click(await screen.findByRole("button", { name: /Em aberto \(1\)/ }));
    expect(screen.getByText("Folha solta")).toBeTruthy();
  });

  it("CorUnica: com um setor arquivado primeiro, Início e Setores usam a mesma cor", async () => {
    const lista = [
      { id: "s0", nome: "Velho", prefixo: "VEL", cor: null, arquivado: true },
      { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, arquivado: false },
    ];
    const item = { tarefa_id: "e1", codigo: "ACT-5", nome: "Folha solta", caminho: [], setor_id: "s1", setor_nome: "Activit", setor_cor: null, prioridade: "media", dia_inteiro: true, dia_do_prazo: true, atrasada: false, progresso: 0 };
    const { fetchFn } = servidor({
      "GET /hoje": () => resposta(200, { data: "2026-12-24", atrasadas: [], do_dia: [item] }),
      "GET /em-aberto": () => resposta(200, [item]),
      "GET /setores": (req) => resposta(200, new URL(req.url).searchParams.get("arquivados") === "true" ? lista : lista.filter((x) => !x.arquivado)),
    }, lista);
    await abrir("/", fetchFn);
    const cod = await screen.findByText("ACT-5");
    await waitFor(() => expect((cod as HTMLElement).style.background).toBe("rgb(234, 88, 12)"));
    cleanup();
    await abrir("/setores", fetchFn);
    const tag = await screen.findByText("ACT");
    expect((tag as HTMLElement).style.background).toBe("rgb(234, 88, 12)");
  });
});

describe("Descrição da área", () => {
  it("CriarComDescricao: o POST leva a descrição", async () => {
    const { fetchFn, chamadas } = servidor({ "POST /setores": () => resposta(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: null, arquivado: false }) });
    await abrir("/setores", fetchFn);
    await screen.findByText("Activit");
    fireEvent.click(screen.getByRole("button", { name: "Nova área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Novo" } });
    fireEvent.change(screen.getByLabelText("Prefixo"), { target: { value: "NOV" } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Estudos de 2027" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST")).toBe(true));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/setores"))!;
    expect(JSON.parse(post.corpo)).toEqual({ nome: "Novo", prefixo: "NOV", descricao: "Estudos de 2027" });
  });

  it("ListaMostraDescricao: aparece embaixo do nome e área sem descrição segue funcionando", async () => {
    const { fetchFn } = servidor({}, [
      { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, descricao: "Trabalho principal", arquivado: false },
      { id: "s3", nome: "Casa", prefixo: "CAS", cor: null, arquivado: false },
    ]);
    await abrir("/setores", fetchFn);
    const item = (await screen.findByText("Activit")).closest("li")!;
    expect(within(item).getByText("Trabalho principal")).toBeTruthy();
    expect(screen.getByText("Casa")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Áreas", level: 1 })).toBeTruthy();
  });

  it("EditarArea: salvar nome e descrição faz PATCH", async () => {
    const { fetchFn, chamadas } = servidor({
      "PATCH /setores/s1": () => resposta(200, { id: "s1", nome: "Activit 2", prefixo: "ACT", cor: null, descricao: "Nova", arquivado: false }),
    });
    await abrir("/setores/s1", fetchFn);
    fireEvent.click(await screen.findByRole("button", { name: "Editar área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Activit 2" } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Nova" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(true));
    const patch = chamadas.find((c) => c.metodo === "PATCH")!;
    expect(JSON.parse(patch.corpo)).toEqual({ nome: "Activit 2", descricao: "Nova" });
  });

  it("LimparDescricao: apagar a descrição manda descricao null; espaços sozinhos não geram PATCH", async () => {
    const lista = [{ id: "s1", nome: "Activit", prefixo: "ACT", cor: null, descricao: "Antiga", arquivado: false }];
    const { fetchFn, chamadas } = servidor({
      "PATCH /setores/s1": () => resposta(200, { ...lista[0], descricao: null }),
    }, lista);
    await abrir("/setores/s1", fetchFn);
    fireEvent.click(await screen.findByRole("button", { name: "Editar área" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Activit  " } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: " Antiga " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar área" })).toBeNull());
    expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Editar área" }));
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(true));
    expect(JSON.parse(chamadas.find((c) => c.metodo === "PATCH")!.corpo)).toEqual({ descricao: null });
  });
});
