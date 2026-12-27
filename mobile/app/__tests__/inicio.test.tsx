import { Text } from "react-native";
import { act, cleanup, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Cache } from "@dion/offline";
import { armazemPadrao, gravarUrlServidor } from "../../src/config";
import { RedeNativa } from "../../src/adaptadores/rede";
import { rotas } from "../../testes/rotas";

const item = (o: Record<string, unknown>): Record<string, unknown> => ({
  tarefa_id: "t0", codigo: "ACT-1", nome: "Tarefa", caminho: [], setor_id: "s1", setor_nome: "Setor",
  setor_cor: null, prioridade: "media", dia_inteiro: true, hora: null, hora_fim: null,
  dia_do_prazo: true, atrasada: false, ocorrencia: null, progresso: 0, ...o,
});

const montarHoje = () => ({
  data: "2026-12-24",
  atrasadas: [
    item({ tarefa_id: "a1", codigo: "ACT-41", nome: "Responder chamado", atrasada: true, fim: "2026-12-24T02:30:00Z" }),
    item({ tarefa_id: "a2", codigo: "FAC-9", nome: "Entregar lista", atrasada: true, fim: "2026-12-21T15:00:00Z" }),
  ],
  do_dia: [
    item({ tarefa_id: "d1", codigo: "ACT-42", nome: "Revisar migração", dia_inteiro: false, hora: "09:00", caminho: ["Paeeon Web"], progresso: 60 }),
    item({ tarefa_id: "d2", codigo: "SYS-7", nome: "Conferir cobrança", setor_id: "s2", setor_nome: "B", setor_cor: "#EA580C" }),
    item({ tarefa_id: "d3", codigo: "FAC-12", nome: "Rotina de estudo", ocorrencia: "pendente" }),
  ],
});

const json = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

type Rota = (url: string) => Promise<Response>;

function servidor(rotasExtra: Record<string, Rota> = {}, hoje = montarHoje()) {
  const chamadas: { metodo: string; url: string }[] = [];
  const f = jest.fn((entrada: Request | string, init?: RequestInit) => {
    const url = typeof entrada === "string" ? entrada : entrada.url;
    const metodo = (typeof entrada === "string" ? init?.method ?? "GET" : entrada.method).toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    chamadas.push({ metodo, url });
    const extra = rotasExtra[`${metodo} ${caminho}`];
    if (extra) return extra(url);
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/eu") return json(200, { id: "u1", nome: "Arthur Orosco", email: "a@b.com" });
    if (caminho === "/hoje") return json(200, hoje);
    if (caminho === "/em-aberto") return json(200, [item({ tarefa_id: "e1", codigo: "ACT-5", nome: "Folha solta" })]);
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (caminho === "/setores") return json(200, [{ id: "s1", nome: "Setor", prefixo: "ACT", cor: null }, { id: "s2", nome: "B", prefixo: "SYS", cor: null }]);
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  });
  globalThis.fetch = f as unknown as typeof fetch;
  return { chamadas, f };
}

function semRede() {
  globalThis.fetch = jest.fn(() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;
}

async function montar() {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  const todas = { ...rotas(), "(abas)/inicio": require("../(abas)/inicio"), "tarefa/[id]": () => <Text>detalhe</Text> };
  return renderRouter(todas, { initialUrl: "/inicio" });
}

const linhaDe = async (id: string) => screen.findByTestId(`linha-${id}`);

async function cacheGravado(armazem: Awaited<ReturnType<typeof armazemPadrao>>, chave: string) {
  const cache = new Cache(armazem);
  for (let i = 0; i < 50; i++) {
    if (await cache.ler(chave)) return;
    await act(async () => {
      await Promise.resolve();
    });
  }
  throw new Error(`cache ${chave} não gravado`);
}

afterEach(() => jest.restoreAllMocks());

describe("Inicio", () => {
  it("SecaoAtrasadas: atrasadas antes de para hoje, com contagem e 'venceu ontem'", async () => {
    const { chamadas } = servidor();
    await montar();
    const atrasadas = await screen.findByRole("header", { name: "Atrasadas (2)" });
    expect(atrasadas).toBeTruthy();
    const titulos = screen.getAllByRole("header").map((h) => h.props.children);
    expect(titulos.indexOf("Atrasadas (2)")).toBeLessThan(titulos.indexOf("Hoje (3)"));
    expect(within(await linhaDe("a1")).getByText("venceu ontem")).toBeTruthy();
    expect(within(await linhaDe("a2")).getByText("venceu há 3 dias")).toBeTruthy();
    const dia = await linhaDe("d1");
    expect(within(dia).getByText("09:00 · Paeeon Web")).toBeTruthy();
    expect(within(dia).getByRole("progressbar").props.accessibilityValue.now).toBe(60);
    expect(screen.getByText("quinta-feira, 24 de dezembro")).toBeTruthy();
    expect(screen.getByLabelText("Nova tarefa")).toBeTruthy();
    expect(chamadas.some((c) => /\/tarefas\/\w+$/.test(c.url) && c.metodo === "GET")).toBe(false);
  });

  it("SemEmAberto: o Início não tem mais a seção Em aberto", async () => {
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    expect(screen.queryByText(/Em aberto/)).toBeNull();
    expect(screen.queryByText("Folha solta")).toBeNull();
  });

  it("SecoesRecolhiveis: Hoje recolhe e reabre", async () => {
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    await fireEvent.press(screen.getByRole("button", { name: "Hoje, 3" }));
    expect(screen.queryByText("Revisar migração")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Hoje, 3" }));
    expect(screen.getByText("Revisar migração")).toBeTruthy();
  });

  it("SemCodigo: códigos de tarefa e prefixos de Área não aparecem", async () => {
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    for (const c of ["ACT-42", "SYS-7", "ACT", "SYS"]) expect(screen.queryByText(c)).toBeNull();
  });

  it("OfflineLeCache: remount offline mostra os mesmos itens e o aviso", async () => {
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    const armazem = await armazemPadrao();
    await cacheGravado(armazem, "hoje");
    await cleanup();
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    semRede();
    await montar();
    expect(await screen.findByText("Revisar migração")).toBeTruthy();
    expect(screen.getByText("Responder chamado")).toBeTruthy();
    expect(screen.getByText(/Dados salvos às \d{2}:\d{2}/)).toBeTruthy();
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });

  it("OcorrenciaOffline: offline, marcar recorrente entra na fila e fica pendente de envio", async () => {
    servidor();
    await montar();
    await screen.findByText("Rotina de estudo");
    const armazem = await armazemPadrao();
    await cacheGravado(armazem, "hoje");
    await cleanup();
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    semRede();
    await montar();
    const d3 = await linhaDe("d3");
    await fireEvent.press(within(d3).getByRole("button", { name: /marcar como feita/i }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    expect(await within(await linhaDe("d3")).findByText("pendente de envio")).toBeTruthy();
    const { Fila } = require("@dion/offline");
    const itens = await new Fila(armazem, async () => "ok", () => "x").listar();
    expect(itens).toHaveLength(1);
    expect(itens[0].tipo).toBe("marcar_ocorrencia");
    expect(itens[0].alvo).toEqual({ tarefaId: "d3", data: "2026-12-24" });
    expect(itens[0].corpo).toEqual({ estado: "feita" });
  });

  it("ConcluirComFilhos: 409 filhos_abertos pede confirmação e repete com confirmar=true", async () => {
    let n = 0;
    const { chamadas } = servidor({
      "POST /tarefas/d2/concluir": (url) => {
        n++;
        if (url.includes("confirmar=true")) return json(200, { id: "d2" });
        return json(409, { codigo: "filhos_abertos", mensagem: "x", detalhes: { quantidade: 2 } });
      },
    });
    await montar();
    const d2 = await linhaDe("d2");
    await fireEvent.press(within(d2).getByRole("button", { name: /^concluir/i }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("2 subtarefas abertas")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(n).toBe(2));
    const posts = chamadas.filter((c) => c.metodo === "POST" && c.url.includes("/concluir"));
    expect(posts[1]!.url).toContain("confirmar=true");
  });

  it("ErroServidorNaoViraCache: 500 com cache gravado mostra erro, não dados velhos", async () => {
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    const armazem = await armazemPadrao();
    await cacheGravado(armazem, "hoje");
    await cleanup();
    servidor({ "GET /hoje": () => json(500, { codigo: "interno", mensagem: "x" }) });
    await montar();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Revisar migração")).toBeNull();
  });

  it("AtrasadaSempreConclui: atrasada nunca manda ocorrência, mesmo vinda com ocorrencia", async () => {
    const hoje = montarHoje();
    hoje.atrasadas[0]!.ocorrencia = "pendente";
    let put = false;
    let concluiu = false;
    servidor(
      {
        "PUT /tarefas/a1/ocorrencias/2026-12-24": () => ((put = true), json(204, null)),
        "POST /tarefas/a1/concluir": () => ((concluiu = true), json(200, { id: "a1" })),
      },
      hoje,
    );
    await montar();
    const a1 = await linhaDe("a1");
    await fireEvent.press(within(a1).getByRole("button", { name: /^concluir/i }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(concluiu).toBe(true));
    expect(put).toBe(false);
  });

  it("PullToRefresh refaz as consultas", async () => {
    const { chamadas } = servidor();
    await montar();
    await screen.findByText("Revisar migração");
    const antes = chamadas.filter((c) => c.url.endsWith("/hoje")).length;
    await act(async () => {
      await screen.getByTestId("inicio-rolagem").props.refreshControl.props.onRefresh();
    });
    expect(chamadas.filter((c) => c.url.endsWith("/hoje")).length).toBeGreaterThan(antes);
  });

  it("FusoDoAparelhoIgnorado: aparelho em UTC, 'venceu ontem' conta pelo dia de São Paulo", async () => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: "UTC" };
    });
    servidor();
    await montar();
    await screen.findByText("Revisar migração");
    const armazem = await armazemPadrao();
    await cacheGravado(armazem, "preferencias");
    await cleanup();
    // /preferencias cai por rede: o fuso vem do cache, nunca do aparelho
    const base = (globalThis.fetch as unknown) as (u: Request | string, i?: RequestInit) => Promise<Response>;
    globalThis.fetch = jest.fn((u: Request | string, i?: RequestInit) =>
      (typeof u === "string" ? u : u.url).includes("/preferencias") ? Promise.reject(new TypeError("rede")) : base(u, i),
    ) as unknown as typeof fetch;
    await montar();
    expect(await within(await linhaDe("a1")).findByText("venceu ontem")).toBeTruthy();
  });

  it("Saudacao: nome vindo de /eu e resumo do dia", async () => {
    servidor();
    await montar();
    expect(await screen.findByText(/^(Bom dia|Boa tarde|Boa noite), Arthur$/)).toBeTruthy();
    expect(screen.getByText("3 para hoje · 2 atrasadas")).toBeTruthy();
  });

  it("SecoesColoridasPorArea: cor da seção e itens agrupados por área", async () => {
    servidor();
    await montar();
    const atrasadas = await screen.findByRole("header", { name: "Atrasadas (2)" });
    expect(atrasadas.props.style).toMatchObject({ color: "#DC2626" });
    expect(screen.getByRole("header", { name: "Hoje (3)" }).props.style).toMatchObject({ color: "#1F4FE0" });
    const s1 = screen.getByTestId("grupo-Hoje-s1");
    expect(within(s1).getByText("Revisar migração")).toBeTruthy();
    expect(within(s1).getByText("Rotina de estudo")).toBeTruthy();
    expect(within(s1).queryByText("Conferir cobrança")).toBeNull();
    const s2 = screen.getByTestId("grupo-Hoje-s2");
    expect(within(s2).getByText("B")).toBeTruthy();
    expect(within(s2).getByText("Conferir cobrança")).toBeTruthy();
  });

  it("TocarAbreDetalhe: tocar na linha navega para a tarefa", async () => {
    servidor();
    await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Abrir Revisar migração" }));
    expect(screen).toHavePathname("/tarefa/d1");
  });

  it("CheckboxConfirma: cancelar não chama a API, confirmar chama", async () => {
    const { chamadas } = servidor({ "POST /tarefas/d2/concluir": () => json(200, { id: "d2" }) });
    await montar();
    const concluir = () => chamadas.filter((c) => c.metodo === "POST" && c.url.includes("/concluir"));
    await fireEvent.press(within(await linhaDe("d2")).getByRole("button", { name: /^concluir/i }));
    expect(await screen.findByText("Concluir Conferir cobrança?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Concluir Conferir cobrança?")).toBeNull();
    expect(concluir()).toHaveLength(0);
    await fireEvent.press(within(await linhaDe("d2")).getByRole("button", { name: /^concluir/i }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(concluir()).toHaveLength(1));
  });
});

describe("Inicio — rotinas", () => {
  const rotina = (o: Record<string, unknown>) => ({
    id: "r1", nome: "Beba água", icone: "cup-water", cor: null, frase: "", dias_semana: [0, 1, 2, 3, 4, 5, 6], horarios: [],
    ativa: true, ordem: 1, sequencia: 0, feita_hoje: false, prevista_hoje: true, ...o,
  });
  const ROTINAS = [
    rotina({}),
    rotina({ id: "r2", nome: "Já feita", feita_hoje: true }),
    rotina({ id: "r3", nome: "Outro dia", prevista_hoje: false }),
    rotina({ id: "r4", nome: "Inativa", ativa: false }),
  ];

  it("SecaoRotinasRecolhida: só previstas e não feitas; marcar envia PUT", async () => {
    const { chamadas } = servidor({
      "GET /rotinas": () => json(200, ROTINAS),
      "PUT /rotinas/r1/marcas/2026-12-24": () => json(204, null),
    });
    await montar();
    const botao = await screen.findByRole("button", { name: "Rotinas, 1" });
    expect(botao.props.accessibilityState).toMatchObject({ expanded: false });
    expect(screen.queryByText("Beba água")).toBeNull();
    await fireEvent.press(botao);
    expect(screen.getByText("Beba água")).toBeTruthy();
    for (const n of ["Já feita", "Outro dia", "Inativa"]) expect(screen.queryByText(n)).toBeNull();
    await fireEvent.press(screen.getByRole("checkbox", { name: "Marcar Beba água" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PUT" && c.url.endsWith("/rotinas/r1/marcas/2026-12-24"))).toBe(true));
    expect(screen.queryByText("Não foi possível marcar. Tente de novo.")).toBeNull();
  });
});

describe("FAB do Início", () => {
  it("FabNavega: o + gira e abre Nova tarefa", async () => {
    servidor();
    const r = await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Nova tarefa" }));
    await waitFor(() => expect(r.getPathname()).toBe("/tarefa/nova"));
  });
});

describe("Sugestões do dia", () => {
  const { hojeNoFuso } = require("@dion/nucleo") as typeof import("@dion/nucleo");
  const hojeDeVerdade = () => ({ ...montarHoje(), data: hojeNoFuso("America/Sao_Paulo", new Date()) });
  const recs = [
    { id: "r1", ordem: 1, titulo: "Revisar Cálculo", motivo: "prova na sexta", tarefa_id: "d1" },
    { id: "r2", ordem: 2, titulo: "Beber água", motivo: "", tarefa_id: null },
  ];

  it("SugestoesAcimaDeAtrasadas: tocar abre a tarefa ligada; × dispensa", async () => {
    let dispensou = false;
    const { chamadas } = servidor({
      "GET /recomendacoes/hoje": () => json(200, dispensou ? recs.slice(1) : recs),
      "POST /recomendacoes/r1/dispensar": () => ((dispensou = true), json(204, null)),
    }, hojeDeVerdade());
    await montar();
    const cabecalho = await screen.findByRole("header", { name: "✨ Sugestões do dia (2)" });
    expect(cabecalho).toBeTruthy();
    const titulos = screen.getAllByRole("header").map((h) => h.props.children);
    expect(titulos.indexOf("✨ Sugestões do dia (2)")).toBeLessThan(titulos.indexOf("Atrasadas (2)"));
    expect(screen.getByText("prova na sexta")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Dispensar Revisar Cálculo" }));
    await waitFor(() => expect(screen.queryByText("Revisar Cálculo")).toBeNull());
    expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/recomendacoes/r1/dispensar"))).toBe(true);
    expect(await screen.findByRole("header", { name: "✨ Sugestões do dia (1)" })).toBeTruthy();
  });

  it("SugestaoAbreTarefa", async () => {
    servidor({ "GET /recomendacoes/hoje": () => json(200, recs) }, hojeDeVerdade());
    await montar();
    await fireEvent.press(await screen.findByRole("button", { name: "Revisar Cálculo" }));
    expect(await screen.findByText("detalhe")).toBeTruthy();
  });

  it("SemSugestoes: lista vazia ou erro não mostra o cartão", async () => {
    servidor({ "GET /recomendacoes/hoje": () => json(200, []) }, hojeDeVerdade());
    await montar();
    await screen.findByText("Revisar migração");
    expect(screen.queryByText(/Sugestões do dia/)).toBeNull();
  });
});
