import { View } from "react-native";
import { act, cleanup, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Cache } from "@dion/offline";
import { armazemPadrao, gravarUrlServidor } from "../../src/config";
import { RedeNativa } from "../../src/adaptadores/rede";
import { rotas } from "../../testes/rotas";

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

const SETORES = [
  { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, arquivado: false },
  { id: "s2", nome: "Antigo", prefixo: "ANT", cor: null, arquivado: true },
];

const json = (status: number, corpo?: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

type Rota = (url: string) => Promise<Response>;

function servidor(extras: Record<string, Rota> = {}) {
  const chamadas: { metodo: string; url: string; corpo: string }[] = [];
  globalThis.fetch = jest.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? null : entrada;
    const url = req ? req.url : (entrada as string);
    const metodo = (req ? req.method : init?.method ?? "GET").toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    chamadas.push({ metodo, url, corpo: req && metodo !== "GET" ? await req.clone().text() : "" });
    const extra = extras[`${metodo} ${caminho}`];
    if (extra) return extra(url);
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/eu") return json(200, { id: "u1", email: "a@b.com" });
    if (caminho === "/setores") return json(200, SETORES);
    if (caminho === "/setores/s1/arvore") return json(200, ARVORE);
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (caminho === "/em-aberto") return json(200, []);
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
  return chamadas;
}

const semRede = () => {
  jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
  globalThis.fetch = jest.fn(() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;
};

async function abrir(url: string) {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  const todas = {
    ...rotas(),
    "(abas)/setores": require("../(abas)/setores"),
    "setor/[id]": require("../setor/[id]"),
    "tarefa/[id]": () => <View />,
  };
  return renderRouter(todas, { initialUrl: url });
}

async function cacheGravado(chave: string) {
  const cache = new Cache(await armazemPadrao());
  for (let i = 0; i < 50; i++) {
    if (await cache.ler(chave)) return;
    await act(async () => {
      await Promise.resolve();
    });
  }
  throw new Error(`cache ${chave} não gravado`);
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

async function preencher(nome: string, prefixo: string) {
  await fireEvent.press(await screen.findByRole("button", { name: "Novo setor" }));
  await fireEvent.changeText(screen.getByLabelText("Nome"), nome);
  await fireEvent.changeText(screen.getByLabelText("Prefixo"), prefixo);
}

describe("Setores", () => {
  it("ArvoreIndentada: 3 níveis, progresso do pai, período no fuso e contagem de subtarefas", async () => {
    servidor();
    await abrir("/setor/s1");
    const raiz = await screen.findByTestId("no-t1");
    const recuos = ["no-t1", "no-t2", "no-t3"].map((id) => screen.getByTestId(id).props.style.marginLeft);
    expect(recuos).toEqual([0, 16, 32]);
    expect(within(raiz).getAllByRole("progressbar")[0]!.props.accessibilityValue).toMatchObject({ now: 45 });
    expect(within(raiz).getByText(/2 subtarefas/)).toBeTruthy();
    expect(within(raiz).getByText(/01\/12 – 31\/12/)).toBeTruthy();
    expect(within(raiz).queryByText(/01\/01/)).toBeNull();
  });

  it("RecolheEExpande: recolher esconde os filhos e expandir os traz de volta", async () => {
    servidor();
    await abrir("/setor/s1");
    await screen.findByText("Tela de agenda");
    await fireEvent.press(screen.getByRole("button", { name: "Recolher Migração Paeeon Web" }));
    expect(screen.queryByText("Tela de agenda")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Expandir Migração Paeeon Web" }));
    expect(screen.getByText("Tela de agenda")).toBeTruthy();
  });

  it("NomeAbreTarefa: tocar no nome navega para /tarefa/:id", async () => {
    servidor();
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByText("Tela de agenda"));
    await waitFor(() => expect(screen).toHavePathname("/tarefa/t2"));
  });

  it("CriarSetorDuplicado: 409 duplicado mostra a mensagem em pt-BR", async () => {
    servidor({ "POST /setores": () => json(409, { codigo: "duplicado", mensagem: "x" }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("Outro", "ACT");
    await fireEvent.press(screen.getByRole("button", { name: "Criar setor" }));
    expect((await screen.findByRole("alert")).props.children).toBe("Já existe um setor com esse prefixo.");
  });

  it("CriarSetor: envia nome, prefixo maiúsculo e cor e recarrega a lista", async () => {
    const chamadas = servidor({ "POST /setores": () => json(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: "#EA580C", arquivado: false }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    const gets = () => chamadas.filter((c) => c.metodo === "GET" && c.url.includes("/setores?")).length;
    const antes = gets();
    await preencher("Novo", "nov");
    await fireEvent.press(screen.getByRole("radio", { name: "Cor #EA580C" }));
    await fireEvent.press(screen.getByRole("button", { name: "Criar setor" }));
    await waitFor(() => expect(gets()).toBeGreaterThan(antes));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/setores"))!;
    expect(JSON.parse(post.corpo)).toEqual({ nome: "Novo", prefixo: "NOV", cor: "#EA580C" });
  });

  it("PostOkInvalidacaoFalha: criar com sucesso não mostra erro de salvamento mesmo se o recarregamento falhar", async () => {
    servidor({
      "POST /setores": () => {
        (globalThis.fetch as jest.Mock).mockImplementation(() => Promise.reject(new Error("falha ao recarregar")));
        return json(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: null, arquivado: false });
      },
    });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("Novo", "NOV");
    await fireEvent.press(screen.getByRole("button", { name: "Criar setor" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Novo setor" })).toBeTruthy());
    expect(screen.queryByText(/Não foi possível salvar/)).toBeNull();
  });

  it("ValidacaoDoServidor: erro validacao mostra a mensagem do servidor", async () => {
    servidor({ "POST /setores": () => json(400, { codigo: "validacao", mensagem: "prefixo inválido" }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("X", "AB");
    await fireEvent.press(screen.getByRole("button", { name: "Criar setor" }));
    expect((await screen.findByRole("alert")).props.children).toBe("prefixo inválido");
  });

  it("ArquivadosRecolhidos: arquivado só aparece ao expandir 'Arquivados'", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByText("Activit");
    expect(screen.queryByText("Antigo")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Arquivados \(1\)/ }));
    expect(screen.getByText("Antigo")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Desarquivar Antigo" })).toBeTruthy();
  });

  it("ArquivarSetor: POST em /arquivar", async () => {
    const chamadas = servidor({ "POST /setores/s1/arquivar": () => json(204) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await fireEvent.press(screen.getByRole("button", { name: "Arquivar Activit" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/setores/s1/arquivar"))).toBe(true));
  });

  it("ContagemDoCache: 'N abertas · M atrasadas' vem da árvore em cache", async () => {
    servidor();
    await abrir("/setor/s1");
    await screen.findByText("Tela de agenda");
    await cacheGravado("arvore:s1");
    await cleanup();
    servidor();
    await abrir("/setores");
    expect(await screen.findByText("2 abertas · 1 atrasada")).toBeTruthy();
  });

  it("ArvoreOffline: a árvore vem do cache e arquivar fica desabilitado", async () => {
    servidor();
    await abrir("/setor/s1");
    await screen.findByText("Tela de agenda");
    await cacheGravado("arvore:s1");
    await cacheGravado("setores-todos");
    await cleanup();
    semRede();
    await abrir("/setor/s1");
    expect(await screen.findByText("Migração Paeeon Web")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Arquivar setor" }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });

  it("ListaOffline: criar e arquivar ficam desabilitados", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByText("Activit");
    await cacheGravado("setores-todos");
    await cleanup();
    semRede();
    await abrir("/setores");
    await screen.findByText("Activit");
    expect(screen.getByRole("button", { name: "Novo setor" }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByRole("button", { name: "Arquivar Activit" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("FormularioAberto: ao perder a conexão, Criar setor fica desabilitado", async () => {
    servidor();
    const ouvintes: Array<(online: boolean) => void> = [];
    jest.spyOn(RedeNativa.prototype, "aoMudar").mockImplementation((fn) => {
      ouvintes.push(fn);
      return () => undefined;
    });
    await abrir("/setores");
    await fireEvent.press(await screen.findByRole("button", { name: "Novo setor" }));
    expect(screen.getByRole("button", { name: "Criar setor" }).props.accessibilityState).toMatchObject({ disabled: false });
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    await act(async () => {
      ouvintes.forEach((fn) => fn(false));
    });
    expect(screen.getByRole("button", { name: "Criar setor" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("EmAberto: lista as tarefas em aberto", async () => {
    const item = { tarefa_id: "e1", codigo: "ACT-5", nome: "Folha solta", caminho: [], setor_id: "s1", setor_nome: "Activit", setor_cor: null, prioridade: "media", dia_inteiro: true, dia_do_prazo: true, atrasada: false, progresso: 0 };
    servidor({ "GET /em-aberto": () => json(200, [item]) });
    await abrir("/setores");
    await fireEvent.press(await screen.findByRole("button", { name: /Em aberto \(1\)/ }));
    expect(screen.getByText("Folha solta")).toBeTruthy();
  });
});
