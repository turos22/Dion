import { act, cleanup, fireEvent, screen, waitFor, within } from "expo-router/testing-library";
import { router } from "expo-router";
import { abrir, cacheGravado, json, semRede, servidor, tarefa, type Chamada } from "../../testes/tarefas";

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

const patches = (cs: Chamada[]) => cs.filter((c) => c.metodo === "PATCH");

describe("Tarefa", () => {
  it("Detalhe: mostra código, caminho, período, metas, reflexão e categorias", async () => {
    servidor({
      "GET /tarefas/t1": () =>
        json(200, tarefa({
          pai_id: "p1", motivo: "Porque sim", categoria_ids: ["c1"], origem_id: "o1", progresso: 50, tem_filhos: true, datas_fixas: false,
          periodo_efetivo: { inicio: "2026-12-01T12:00:00Z", fim: "2026-12-31T12:00:00Z" },
          metas: [{ id: "m1", texto: "Ler", feita: true }, { id: "m2", texto: "Resumir", feita: false }],
        })),
      "GET /tarefas/p1": () => json(200, tarefa({ id: "p1", codigo: "ACT-0", nome: "Pai" })),
      "GET /categorias": () => json(200, [{ id: "c1", nome: "Estudo" }]),
      "GET /origens": () => json(200, [{ id: "o1", nome: "Reunião" }]),
    });
    await abrir("/tarefa/t1");
    expect(await screen.findByText("Activit › Pai")).toBeTruthy();
    expect(screen.queryByText("ACT-1")).toBeNull();
    expect(screen.getByTestId("cartao-nome")).toBeTruthy();
    expect(screen.getByTestId("cartao-detalhes")).toBeTruthy();
    expect(screen.getByTestId("cartao-textos")).toBeTruthy();
    expect(screen.getByText("Período efetivo: 01/12 – 31/12")).toBeTruthy();
    expect(screen.getByText("Metas 1/2")).toBeTruthy();
    expect(screen.queryByDisplayValue("Porque sim")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Reflexão" }));
    expect(screen.getByDisplayValue("Porque sim")).toBeTruthy();
    expect(await screen.findByText("Categorias: Estudo")).toBeTruthy();
    expect(await screen.findByText("Origem: Reunião")).toBeTruthy();
  });

  it("PatchSoAlterados: envia só nome e descrição vazia", async () => {
    const chamadas = servidor({ "PATCH /tarefas/t1": () => json(200, tarefa({ nome: "Novo", descricao: "" })) });
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Novo");
    await fireEvent.changeText(screen.getByLabelText("Descrição"), "");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ nome: "Novo", descricao: "" });
  });

  it("LembreteLimpo: apagar o lembrete usa limpar", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ lembrete_minutos_antes: 30 })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Lembrete (minutos antes)"), "");
    await fireEvent.press(await screen.findByRole("radio", { name: "Alta" }));
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ prioridade: "alta", limpar: ["lembrete_minutos_antes"] });
  });

  it("EncolherPaiConfirma: conflito_periodo lista as afetadas e confirmar repete com confirmar=true", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ tem_filhos: true, datas_fixas: true, inicio_dia: "2026-12-01", fim_dia: "2026-12-31" })),
      "PATCH /tarefas/t1": (c) =>
        c.url.includes("confirmar=true")
          ? json(200, tarefa({ fim_dia: "2026-12-15" }))
          : json(409, {
              codigo: "conflito_periodo", mensagem: "x",
              detalhes: { afetadas: [{ tarefa_id: "t2", codigo: "ACT-2", nome: "Filho", atual: { inicio: "2026-12-20T03:00:00Z", fim: "2026-12-25T03:00:00Z" }, ajustado: { inicio: "2026-12-15T03:00:00Z", fim: "2026-12-15T03:00:00Z" } }] },
            }),
    });
    await abrir("/tarefa/t1");
    expect(await screen.findByDisplayValue("31/12/2026")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Data de fim"), "15122026");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Ajustar o período das subtarefas?")).toBeTruthy();
    expect(screen.getByText("Filho: 20/12–25/12 → 15/12–15/12")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(2));
    const [p1, p2] = patches(chamadas);
    expect(p1!.url).not.toContain("confirmar");
    expect(p2!.url).toContain("confirmar=true");
    expect(JSON.parse(p2!.corpo)).toEqual({ fim_dia: "2026-12-15" });
  });

  it("RecorrenciaSomenteLeitura: recorrência, janelas e datas fixas só em texto com Edite no computador", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () =>
        json(200, tarefa({
          recorrencia: { frequencia: "semanal", intervalo: 1, dias_semana: [1, 3], inicio: "2026-12-01", hora: "07:00" },
          janelas: [{ dias_semana: [1], inicio: "08:00", fim: "10:00" }],
          tem_filhos: true, datas_fixas: true, inicio_dia: "2026-12-01", fim_dia: "2026-12-31",
        })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    expect(await screen.findByText("A cada semana · Segunda, Quarta · às 07:00 · desde 01/12/2026")).toBeTruthy();
    expect(screen.getByText("Segunda · 08:00–10:00")).toBeTruthy();
    expect(screen.getByText("Datas fixas: período definido por você")).toBeTruthy();
    expect(screen.getAllByText("Edite no computador").length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByRole("button", { name: "Mover" })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Nome"), "Outra");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ nome: "Outra" });
  });

  it("DataInteira: data e hora em linhas separadas para dd/mm/aaaa caber em 360dp", async () => {
    servidor({ "GET /tarefas/t1": () => json(200, tarefa({ dia_inteiro: false, inicio: "2026-12-30T12:00:00Z" })) });
    await abrir("/tarefa/t1");
    const linha = await screen.findByTestId("linha-data-início");
    expect(within(linha).getByLabelText("Data de início")).toBeTruthy();
    expect(within(linha).queryByLabelText("Hora de início")).toBeNull();
    expect(within(screen.getByTestId("linha-hora-início")).getByLabelText("Hora de início")).toBeTruthy();
  });

  it("HoraNoFuso: 19:00 em São Paulo vira 22:00Z", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ dia_inteiro: false, inicio: "2026-12-30T12:00:00Z", fim: "2026-12-30T23:00:00Z" })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    expect(await screen.findByDisplayValue("09:00")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Hora de início"), "19:00");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ inicio: "2026-12-30T22:00:00.000Z" });
  });

  it("HoraInvalida: hora fora de HH:MM mostra erro e não envia", async () => {
    const chamadas = servidor({ "GET /tarefas/t1": () => json(200, tarefa({ dia_inteiro: false, inicio: "2026-12-30T12:00:00Z" })) });
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Hora de início"), "25:00");
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    expect(await screen.findByText("Hora inválida. Use HH:MM.")).toBeTruthy();
    expect(patches(chamadas)).toHaveLength(0);
  });

  it("ConcluirFilhosAbertos: pede confirmação e repete com confirmar=true", async () => {
    const chamadas = servidor({
      "POST /tarefas/t1/concluir": (c) =>
        c.url.includes("confirmar=true") ? json(200, tarefa({ estado: "concluida" })) : json(409, { codigo: "filhos_abertos", mensagem: "x", detalhes: { quantidade: 2 } }),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByRole("button", { name: "Concluir" }));
    expect(await screen.findByText("Concluir Tarefa mesmo assim?")).toBeTruthy();
    expect(screen.getByText("2 subtarefas abertas")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(chamadas.some((c) => c.url.includes("/concluir?confirmar=true"))).toBe(true));
  });

  it("CancelarEReabrir: cancelar e reabrir chamam os endpoints", async () => {
    const chamadas = servidor({
      "POST /tarefas/t1/cancelar": () => json(200, tarefa({ estado: "cancelada" })),
      "GET /tarefas/t1": () => json(200, tarefa({ estado: chamadas.some((c) => c.url.endsWith("/cancelar")) ? "cancelada" : "aberta" })),
      "POST /tarefas/t1/reabrir": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByRole("button", { name: "Cancelar tarefa" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/reabrir"))).toBe(true));
  });

  it("MarcarMeta: marcar a meta e salvar envia as metas com ela feita", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ metas: [{ id: "m1", texto: "Ler", feita: false, ordem: 0 }] })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Ler" }));
    expect(patches(chamadas)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ metas: [{ id: "m1", texto: "Ler", feita: true }] });
  });

  it("OfflineSomenteLeitura: sem conexão mostra o aviso e desativa edição e ações", async () => {
    servidor();
    await abrir("/tarefa/t1");
    await screen.findByLabelText("Nome");
    await cacheGravado("tarefa:t1");
    await cleanup();
    semRede();
    await abrir("/tarefa/t1");
    expect(await screen.findByText(/Sem conexão/)).toBeTruthy();
    expect(screen.getByLabelText("Nome").props.editable).toBe(false);
    for (const nome of ["Salvar", "Concluir", "Cancelar tarefa"]) {
      expect(screen.getByRole("button", { name: nome }).props.accessibilityState).toMatchObject({ disabled: true });
    }
    expect(within(screen.getByTestId("tarefa")).getByText("Indisponível offline. Edite quando a conexão voltar.")).toBeTruthy();
  });

  it("RodapeSemTruncar: Excluir é só ícone e os rótulos não são cortados", async () => {
    servidor();
    await abrir("/tarefa/t1");
    const barra = await screen.findByTestId("barra-acoes");
    expect(within(barra).queryByText("Excluir")).toBeNull();
    expect(within(barra).getByRole("button", { name: "Excluir" })).toBeTruthy();
    // Margem interna curta: em 360dp os dois rótulos com ícone cabem lado a lado.
    for (const rotulo of ["Concluir", "Cancelar"]) {
      const estilo = [within(barra).getByText(rotulo).props.style].flat(5).filter(Boolean);
      expect(estilo.at(-1)?.marginHorizontal ?? estilo.findLast((e: { marginHorizontal?: number }) => e.marginHorizontal != null)?.marginHorizontal).toBeLessThanOrEqual(8);
    }
  });

  it("AdicionarMeta: meta nova vai na lista inteira do PATCH", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ metas: [{ id: "m1", texto: "Ler", feita: true, ordem: 0 }] })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Nova meta"), "Resumir");
    await fireEvent.press(screen.getByRole("button", { name: "Adicionar meta" }));
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ metas: [{ id: "m1", texto: "Ler", feita: true }, { texto: "Resumir", feita: false }] });
  });

  it("RemoverMeta: remover e salvar manda a lista sem ela", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ metas: [{ id: "m1", texto: "Ler", feita: false }, { id: "m2", texto: "Resumir", feita: false }] })),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByRole("button", { name: "Remover meta Ler" }));
    expect(screen.queryByRole("checkbox", { name: "Ler" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ metas: [{ id: "m2", texto: "Resumir", feita: false }] });
  });

  it("ExcluirConfirma: cancelar não apaga, confirmar chama DELETE", async () => {
    const chamadas = servidor({ "DELETE /tarefas/t1": () => json(204) });
    await abrir("/tarefa/t1");
    const deletes = () => chamadas.filter((c) => c.metodo === "DELETE");
    await fireEvent.press(await screen.findByRole("button", { name: "Excluir" }));
    expect(await screen.findByText("Excluir Tarefa?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(deletes()).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Excluir" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(deletes()).toHaveLength(1));
  });

  it("SairComAlteracoes: sair com edição pendente pergunta antes de descartar", async () => {
    servidor();
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Mudou");
    await fireEvent.press(screen.getByRole("link"));
    expect(await screen.findByText("Descartar alterações?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen).toHavePathname("/tarefa/t1");
    await fireEvent.press(screen.getByRole("link"));
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen).toHavePathname("/setor/s1"));
  });

  it("VoltarAndroidComAlteracoes: voltar do aparelho pergunta uma vez e Descartar sai de primeira", async () => {
    const { BackHandler } = require("react-native");
    const ouvintes: (() => boolean)[] = [];
    const original = BackHandler.addEventListener;
    jest.spyOn(BackHandler, "addEventListener").mockImplementation((...args: unknown[]) => {
      const f = args[1] as () => boolean;
      ouvintes.push(f);
      const sub = original.apply(BackHandler, args);
      return { remove: () => { ouvintes.splice(ouvintes.indexOf(f), 1); sub.remove(); } };
    });
    const voltarDoAparelho = () => act(() => { for (const f of [...ouvintes].reverse()) if (f()) return; });
    servidor();
    await abrir("/setor/s1");
    await act(() => router.push("/tarefa/t1"));
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Mudou");
    await voltarDoAparelho();
    expect(await screen.findAllByText("Descartar alterações?")).toHaveLength(1);
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen).toHavePathname("/setor/s1"));
    expect(screen.queryByText("Descartar alterações?")).toBeNull();
  });

  it("SairSemAlteracoes: sem edição sai direto", async () => {
    servidor();
    await abrir("/tarefa/t1");
    await screen.findByLabelText("Nome");
    await fireEvent.press(screen.getByRole("link"));
    await waitFor(() => expect(screen).toHavePathname("/setor/s1"));
    expect(screen.queryByText("Descartar alterações?")).toBeNull();
  });

  it("AcaoComAlteracoes: concluir com edição pendente pede salvar ou descartar", async () => {
    const chamadas = servidor({ "POST /tarefas/t1/concluir": () => json(200, tarefa({ estado: "concluida" })) });
    await abrir("/tarefa/t1");
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Mudou");
    await fireEvent.press(screen.getByRole("button", { name: "Concluir" }));
    expect(await screen.findByText("Há alterações não salvas")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(chamadas.some((c) => c.url.includes("/concluir"))).toBe(false);
    await fireEvent.press(screen.getByRole("button", { name: "Concluir" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(chamadas.some((c) => c.url.includes("/concluir"))).toBe(true));
  });

  it("ExcluirSemFlash: sai da tela antes de recarregar e não mostra erro de carregamento", async () => {
    let apagada = false;
    servidor({
      "DELETE /tarefas/t1": () => ((apagada = true), json(204)),
      "GET /tarefas/t1": () => (apagada ? json(404, { codigo: "nao_encontrado", mensagem: "x" }) : json(200, tarefa())),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByRole("button", { name: "Excluir" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen).toHavePathname("/inicio"));
    expect(screen.queryByText("Não foi possível carregar a tarefa.")).toBeNull();
  });

  it("DestinoLembreteDesconectado: Google desabilitado com dica", async () => {
    servidor({ "GET /tarefas/t1": () => json(200, tarefa({ lembrete_minutos_antes: 30, lembrete_destino: "app" })) });
    await abrir("/tarefa/t1");
    expect(await screen.findByText("Avisar no")).toBeTruthy();
    expect(await screen.findByText("Conecte o Google Agenda nas Configurações.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Google" })).toBeDisabled();
  });

  it("DestinoLembreteEnvia: conectado, Ambos vai no PATCH", async () => {
    const chamadas = servidor({
      "GET /tarefas/t1": () => json(200, tarefa({ lembrete_minutos_antes: 30, lembrete_destino: "app" })),
      "GET /integracoes/google": () => json(200, { configurada: true, conectada: true, revogada: false }),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await waitFor(() => expect(screen.getByRole("button", { name: "Ambos" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "Ambos" }));
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ lembrete_destino: "ambos" });
  });

  it("DestinoSemLembrete: sem lembrete o seletor some", async () => {
    servidor();
    await abrir("/tarefa/t1");
    await screen.findByLabelText("Lembrete (minutos antes)");
    expect(screen.queryByText("Avisar no")).toBeNull();
  });

  it("Sugerir: preenche só Como/Porque vazios como rascunho e salva no PATCH", async () => {
    const chamadas = servidor({
      "GET /ia": () => json(200, { disponivel: true }),
      "GET /tarefas/t1": () => json(200, tarefa({ motivo: "Meu motivo" })),
      "POST /tarefas/t1/sugerir-reflexao": () => json(200, { motivo: "Outro", como: "Passo a passo", porque: "Ganho" }),
      "PATCH /tarefas/t1": () => json(200, tarefa()),
    });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByLabelText("Sugerir reflexão"));
    expect(await screen.findByDisplayValue("Passo a passo")).toBeTruthy();
    expect(screen.getByDisplayValue("Meu motivo")).toBeTruthy();
    expect(screen.queryByDisplayValue("Outro")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ como: "Passo a passo", porque: "Ganho" });
  });

  it("Sugerir: escondido sem IA e aviso no teto", async () => {
    servidor();
    await abrir("/tarefa/t1");
    await screen.findByLabelText("Nome");
    expect(screen.queryByLabelText("Sugerir reflexão")).toBeNull();
    await cleanup();
    servidor({ "GET /ia": () => json(200, { disponivel: true }), "POST /tarefas/t1/sugerir-reflexao": () => json(429, { codigo: "teto_ia", mensagem: "x" }) });
    await abrir("/tarefa/t1");
    await fireEvent.press(await screen.findByLabelText("Sugerir reflexão"));
    expect(await screen.findByText("Limite mensal da IA atingido.")).toBeTruthy();
  });
});
