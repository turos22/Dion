import { View } from "react-native";
import { act, cleanup, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { launchImageLibraryAsync } from "expo-image-picker";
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
  { tarefa: tarefa({ id: "t5", codigo: "ACT-50", nome: "Tarefa solta" }), filhos: [] },
];

const SETORES = [
  { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, descricao: "Sistemas da clínica", arquivado: false },
  { id: "s2", nome: "Antigo", prefixo: "ANT", cor: null, descricao: null, arquivado: true },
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
    if (caminho === "/tarefas/t2/concluir" || caminho === "/tarefas/t4/concluir") return json(200, { id: "t4" });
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

async function preencher(nome: string, prefixo: string, descricao?: string) {
  await fireEvent.press(await screen.findByRole("button", { name: "Nova área" }));
  await fireEvent.changeText(screen.getByLabelText("Nome"), nome);
  await fireEvent.changeText(screen.getByLabelText("Prefixo"), prefixo);
  if (descricao) await fireEvent.changeText(screen.getByLabelText("Descrição"), descricao);
}

const posts = (chamadas: { metodo: string; url: string; corpo: string }[], fim: string) =>
  chamadas.filter((c) => c.metodo === "POST" && c.url.endsWith(fim));

describe("Detalhe da área", () => {
  it("CartaoPorRaiz: cada raiz é um cartão e as subtarefas são tópicos dentro do cartão da raiz", async () => {
    servidor();
    await abrir("/setor/s1");
    const raiz = await screen.findByTestId("cartao-t1");
    expect(within(raiz).getByText("Migração Paeeon Web")).toBeTruthy();
    expect(within(raiz).getByTestId("topico-t2")).toBeTruthy();
    expect(within(raiz).getByTestId("topico-t3")).toBeTruthy();
    expect(within(raiz).getByTestId("topico-t4")).toBeTruthy();
    expect(within(raiz).getByText("⊑ 0/3")).toBeTruthy();
    // O glifo ⊑ estoura a caixa à esquerda; o conteúdo do cartão precisa de folga da barra lateral.
    expect(within(raiz).getByTestId("conteudo-cartao").props.style.paddingLeft).toBeGreaterThanOrEqual(16);
    expect(within(raiz).getByText("⊑ 0/3").props.style.paddingLeft).toBeGreaterThanOrEqual(2);
    for (const c of ["ACT-30", "ACT-42", "ACT-43", "ACT-44"]) expect(within(raiz).queryByText(c)).toBeNull();
    expect(screen.queryByText(/› ACT/)).toBeNull();
    const recuos = ["topico-t2", "topico-t3"].map((id) => screen.getByTestId(id).props.style.marginLeft);
    expect(recuos).toEqual([0, 16]);
    expect(screen.getByTestId("cartao-t5")).toBeTruthy();
    expect(within(screen.getByTestId("cartao-t5")).queryByTestId(/topico-/)).toBeNull();
    expect(within(raiz).getAllByRole("progressbar")[0]!.props.accessibilityValue).toMatchObject({ now: 45 });
    expect(within(raiz).getByText(/01\/12 – 31\/12/)).toBeTruthy();
  });

  it("CabecalhoDescricao: mostra nome e descrição da área", async () => {
    servidor();
    await abrir("/setor/s1");
    expect(await screen.findByText("Sistemas da clínica")).toBeTruthy();
  });

  it("NomeAbreTarefa: tocar no nome navega para /tarefa/:id", async () => {
    servidor();
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByText("Tela de agenda"));
    await waitFor(() => expect(screen).toHavePathname("/tarefa/t2"));
  });

  it("CheckboxPedeConfirmacao: cancelar não chama a API e confirmar conclui", async () => {
    const chamadas = servidor();
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Concluir Tela de prontuário" }));
    expect(await screen.findByText("Concluir Tela de prontuário?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Concluir Tela de prontuário?")).toBeNull();
    expect(posts(chamadas, "/concluir")).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Concluir Tela de prontuário" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(posts(chamadas, "/tarefas/t4/concluir")).toHaveLength(1));
  });

  it("RaizSemFilhosTemCheckbox: raiz sem filhos conclui com confirmação; raiz com filhos não tem checkbox", async () => {
    const chamadas = servidor({ "POST /tarefas/t5/concluir": () => json(200, { id: "t5" }) });
    await abrir("/setor/s1");
    await screen.findByTestId("cartao-t1");
    expect(screen.queryByRole("button", { name: "Concluir Migração Paeeon Web" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Concluir Tarefa solta" }));
    expect(await screen.findByText("Concluir Tarefa solta?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(posts(chamadas, "/tarefas/t5/concluir")).toHaveLength(1));
  });

  it("EditarAreaSoCamposAlterados: PATCH só com o que mudou e descrição apagada vira null", async () => {
    const chamadas = servidor({ "PATCH /setores/s1": () => json(200, SETORES[0]) });
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Editar área" }));
    await fireEvent.changeText(screen.getByLabelText("Descrição"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(true));
    expect(JSON.parse(chamadas.find((c) => c.metodo === "PATCH")!.corpo)).toEqual({ descricao: null });
  });

  it("EditarAreaNome: muda só o nome", async () => {
    const chamadas = servidor({ "PATCH /setores/s1": () => json(200, SETORES[0]) });
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Editar área" }));
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Activit 2");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(true));
    expect(JSON.parse(chamadas.find((c) => c.metodo === "PATCH")!.corpo)).toEqual({ nome: "Activit 2" });
  });

  it("ArquivarArea: POST em /arquivar", async () => {
    const chamadas = servidor({ "POST /setores/s1/arquivar": () => json(204) });
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Arquivar área" }));
    await waitFor(() => expect(posts(chamadas, "/setores/s1/arquivar")).toHaveLength(1));
  });

  it("DetalheOffline: árvore do cache; editar e arquivar ficam desabilitados", async () => {
    servidor();
    await abrir("/setor/s1");
    await screen.findByText("Tela de agenda");
    await cacheGravado("arvore:s1");
    await cacheGravado("setores-todos");
    await cleanup();
    semRede();
    await abrir("/setor/s1");
    expect(await screen.findByText("Migração Paeeon Web")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Arquivar área" }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getByRole("button", { name: "Editar área" }).props.accessibilityState).toMatchObject({ disabled: true });
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });
});

describe("Áreas", () => {
  it("GradeComDescricao: cartão mostra nome e descrição e abre o detalhe", async () => {
    servidor();
    await abrir("/setores");
    expect(await screen.findByText("Activit")).toBeTruthy();
    expect(screen.getByText("Sistemas da clínica")).toBeTruthy();
    await fireEvent.press(screen.getByText("Activit"));
    await waitFor(() => expect(screen).toHavePathname("/setor/s1"));
  });

  it("ContagemDoCache: 'N abertas · M atrasadas' vem da árvore em cache", async () => {
    servidor();
    await abrir("/setor/s1");
    await screen.findByText("Tela de agenda");
    await cacheGravado("arvore:s1");
    await cleanup();
    servidor();
    await abrir("/setores");
    expect(await screen.findByText("3 abertas · 1 atrasada")).toBeTruthy();
  });

  it("CriarAreaComDescricao: envia nome, prefixo maiúsculo, cor e descrição e recarrega a lista", async () => {
    const chamadas = servidor({ "POST /setores": () => json(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: "#EA580C", descricao: "Nova desc", arquivado: false }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    const gets = () => chamadas.filter((c) => c.metodo === "GET" && c.url.includes("/setores?")).length;
    const antes = gets();
    await preencher("Novo", "nov", "Nova desc");
    await fireEvent.press(screen.getByRole("radio", { name: "Cor #EA580C" }));
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(gets()).toBeGreaterThan(antes));
    expect(JSON.parse(posts(chamadas, "/setores")[0]!.corpo)).toEqual({ nome: "Novo", prefixo: "NOV", cor: "#EA580C", descricao: "Nova desc" });
  });

  it("CriarAreaSemDescricao: não envia o campo", async () => {
    const chamadas = servidor({ "POST /setores": () => json(201, { id: "s9", nome: "N", prefixo: "NO", cor: null, descricao: null, arquivado: false }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("N", "NO");
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(posts(chamadas, "/setores")).toHaveLength(1));
    expect(JSON.parse(posts(chamadas, "/setores")[0]!.corpo)).toEqual({ nome: "N", prefixo: "NO" });
  });

  it("CriarAreaDuplicada: 409 duplicado mostra a mensagem em pt-BR", async () => {
    servidor({ "POST /setores": () => json(409, { codigo: "duplicado", mensagem: "x" }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("Outro", "ACT");
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    expect((await screen.findByRole("alert")).props.children).toBe("Já existe uma área com esse prefixo.");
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
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Nova área" })).toBeTruthy());
    expect(screen.queryByText(/Não foi possível salvar/)).toBeNull();
  });

  it("ValidacaoDoServidor: erro validacao mostra a mensagem do servidor", async () => {
    servidor({ "POST /setores": () => json(400, { codigo: "validacao", mensagem: "prefixo inválido" }) });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("X", "AB");
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    expect((await screen.findByRole("alert")).props.children).toBe("prefixo inválido");
  });

  it("FormularioUsaTela: o formulário fica dentro da Tela com teclado", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByText("Activit");
    expect(screen.getByTestId("tela-areas")).toBeTruthy();
  });

  it("ArquivadosRecolhidos: arquivada só aparece ao expandir 'Arquivadas'", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByText("Activit");
    expect(screen.queryByText("Antigo")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Arquivadas \(1\)/ }));
    expect(screen.getByText("Antigo")).toBeTruthy();
  });

  it("NovaAreaComFormularioAberto: o cartão fica desabilitado no estado de acessibilidade", async () => {
    servidor();
    await abrir("/setores");
    await fireEvent.press(await screen.findByRole("button", { name: "Nova área" }));
    expect(screen.getByRole("button", { name: "Nova área" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("ListaOffline: Nova área fica desabilitada", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByText("Activit");
    await cacheGravado("setores-todos");
    await cleanup();
    semRede();
    await abrir("/setores");
    await screen.findByText("Activit");
    expect(screen.getByRole("button", { name: "Nova área" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("FormularioAberto: ao perder a conexão, Criar área fica desabilitado", async () => {
    servidor();
    const ouvintes: Array<(online: boolean) => void> = [];
    jest.spyOn(RedeNativa.prototype, "aoMudar").mockImplementation((fn) => {
      ouvintes.push(fn);
      return () => undefined;
    });
    await abrir("/setores");
    await fireEvent.press(await screen.findByRole("button", { name: "Nova área" }));
    expect(screen.getByRole("button", { name: "Criar área" }).props.accessibilityState).toMatchObject({ disabled: false });
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    await act(async () => {
      ouvintes.forEach((fn) => fn(false));
    });
    expect(screen.getByRole("button", { name: "Criar área" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("SemEmAberto: Áreas não tem mais a seção Em aberto", async () => {
    servidor();
    await abrir("/setores");
    await screen.findByRole("button", { name: "Nova área" });
    expect(screen.queryByText(/Em aberto/)).toBeNull();
    expect(screen.queryByText("+ Nova área")).toBeNull();
  });

  it("FabNovaArea: o FAB + abre o formulário de área", async () => {
    servidor();
    await abrir("/setores");
    expect(screen.queryByRole("button", { name: "Criar área" })).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Nova área" }));
    expect(await screen.findByRole("button", { name: "Criar área" })).toBeTruthy();
  });
});

describe("Foto da área", () => {
  const COM_FOTO = [{ ...SETORES[0], foto_versao: "v1" }, SETORES[1]];
  const servidorComFoto = (extras: Record<string, Rota> = {}) =>
    servidor({ "GET /setores": () => json(200, COM_FOTO), ...extras });
  const escolhida = () =>
    (launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///f.jpg", width: 400, height: 300 }],
    });

  it("CartaoComFoto: imagem com token no header e versão na URL; sem foto mostra a faixa", async () => {
    servidorComFoto();
    await abrir("/setores");
    const img = await screen.findByTestId("foto-area-s1");
    expect(img.props.source).toMatchObject({ uri: "https://dion.exemplo.com/api/v1/setores/s1/foto?v=v1", headers: { Authorization: "Bearer a" } });
    expect(screen.queryByTestId("faixa-area-s1")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: /Arquivadas/ }));
    expect(screen.getByTestId("faixa-area-s2")).toBeTruthy();
  });

  it("EscolherFotoNaEdicao: envia PUT image/jpeg da Área", async () => {
    escolhida();
    const chamadas = servidor({ "PUT /setores/s1/foto": () => json(204) });
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Editar área" }));
    globalThis.fetch = ((orig) =>
      jest.fn((e: Request | string, i?: RequestInit) =>
        typeof e === "string" && e.startsWith("file://") ? Promise.resolve(new Response("jpeg")) : orig(e, i),
      ))(globalThis.fetch) as unknown as typeof fetch;
    await fireEvent.press(screen.getByRole("button", { name: "Escolher foto" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PUT" && c.url.endsWith("/setores/s1/foto"))).toBe(true));
  });

  it("RemoverFoto: DELETE na foto", async () => {
    const chamadas = servidorComFoto({ "DELETE /setores/s1/foto": () => json(204) });
    await abrir("/setor/s1");
    await fireEvent.press(await screen.findByRole("button", { name: "Editar área" }));
    expect(screen.getByRole("button", { name: "Trocar foto" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Remover foto" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE" && c.url.endsWith("/setores/s1/foto"))).toBe(true));
  });

  it("CriarComFoto: depois do POST envia a foto da Área criada", async () => {
    escolhida();
    const chamadas = servidor({
      "POST /setores": () => json(201, { id: "s9", nome: "Novo", prefixo: "NOV", cor: null, descricao: null, arquivado: false }),
      "PUT /setores/s9/foto": () => json(204),
    });
    await abrir("/setores");
    await screen.findByText("Activit");
    await preencher("Novo", "NOV");
    const orig = globalThis.fetch;
    globalThis.fetch = jest.fn((e: Request | string, i?: RequestInit) =>
      typeof e === "string" && e.startsWith("file://") ? Promise.resolve(new Response("jpeg")) : orig(e, i),
    ) as unknown as typeof fetch;
    await fireEvent.press(screen.getByRole("button", { name: "Escolher foto" }));
    await screen.findByTestId("previa-foto");
    await fireEvent.press(screen.getByRole("button", { name: "Criar área" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PUT" && c.url.endsWith("/setores/s9/foto"))).toBe(true));
  });

  it("FotoOffline: Escolher foto fica desabilitado com a dica", async () => {
    servidor();
    const ouvintes: Array<(online: boolean) => void> = [];
    jest.spyOn(RedeNativa.prototype, "aoMudar").mockImplementation((fn) => {
      ouvintes.push(fn);
      return () => undefined;
    });
    await abrir("/setores");
    await fireEvent.press(await screen.findByRole("button", { name: "Nova área" }));
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    await act(async () => {
      ouvintes.forEach((fn) => fn(false));
    });
    const botao = screen.getByRole("button", { name: "Escolher foto" });
    expect(botao.props.accessibilityState).toMatchObject({ disabled: true });
    expect(botao.props.accessibilityHint).toBe("Indisponível sem conexão");
  });
});
