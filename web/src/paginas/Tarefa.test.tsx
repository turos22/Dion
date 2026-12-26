import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Cache } from "@dion/offline";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";
import { servidorTarefas, tarefaBase } from "../testes/servidorTarefas";

const abrir = (fetchFn: typeof fetch, banco?: Parameters<typeof montar>[3]) => {
  simularLargura(1200);
  return montar("/tarefas/t1", fetchFn, armazenamentoFalso("r0"), banco);
};

const patches = (chamadas: { metodo: string; url: string; corpo: string }[]) => chamadas.filter((c) => c.metodo === "PATCH");

afterEach(() => vi.restoreAllMocks());

describe("Tarefa", () => {
  it("EncolherPaiConfirma: 409 conflito_periodo lista as afetadas e confirmar repete com confirmar=true", async () => {
    const { fetchFn, chamadas } = servidorTarefas({
      "PATCH /tarefas/t1": (req) =>
        new URL(req.url).searchParams.get("confirmar") === "true"
          ? resposta(200, tarefaBase({ fim_dia: "2026-12-15" }))
          : resposta(409, {
              codigo: "conflito_periodo",
              mensagem: "x",
              detalhes: {
                afetadas: [
                  {
                    tarefa_id: "t2", codigo: "ACT-2", nome: "Filho",
                    atual: { inicio: "2026-12-20T03:00:00Z", fim: "2026-12-25T03:00:00Z" },
                    ajustado: { inicio: "2026-12-15T03:00:00Z", fim: "2026-12-15T03:00:00Z" },
                  },
                ],
              },
            }),
    });
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Fim"), { target: { value: "2026-12-15" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("ACT-2 · Filho: 20/12–25/12 → 15/12–15/12")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(2));
    const [primeiro, segundo] = patches(chamadas);
    expect(new URL(primeiro!.url).searchParams.get("confirmar")).toBeNull();
    expect(new URL(segundo!.url).searchParams.get("confirmar")).toBe("true");
    expect(JSON.parse(segundo!.corpo)).toEqual({ fim_dia: "2026-12-15" });
  });

  it("PatchSoAlterados: mudar só o nome manda exatamente {nome}", async () => {
    const { fetchFn, chamadas } = servidorTarefas({ "PATCH /tarefas/t1": () => resposta(200, tarefaBase({ nome: "Novo" })) });
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Novo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ nome: "Novo" });
  });

  it("LimparCampo: apagar o lembrete põe o campo em limpar; apagar a descrição manda texto vazio", async () => {
    const { fetchFn, chamadas } = servidorTarefas({ "PATCH /tarefas/t1": () => resposta(200, tarefaBase()) });
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Lembrete (minutos antes)"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ descricao: "", limpar: ["lembrete_minutos_antes"] });
  });

  it("ForaDoPeriodo: mostra o limite do pai", async () => {
    const { fetchFn } = servidorTarefas({
      "PATCH /tarefas/t1": () =>
        resposta(422, { codigo: "fora_do_periodo", mensagem: "x", detalhes: { limite: { inicio: "2026-12-01T03:00:00Z", fim: "2026-12-20T03:00:00Z" } } }),
    });
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Nome"), { target: { value: "Novo" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Fora do período do pai (01/12 – 20/12)");
  });

  it("HoraNoFuso: com hora, o instante vai no fuso das preferências", async () => {
    const { fetchFn, chamadas } = servidorTarefas(
      { "PATCH /tarefas/t1": () => resposta(200, tarefaBase()) },
      tarefaBase({ dia_inteiro: false, inicio_dia: null, fim_dia: null, inicio: "2026-12-24T12:00:00Z", fim: "2026-12-24T13:00:00Z", tem_filhos: false }),
    );
    await abrir(fetchFn);
    const fim = (await screen.findByLabelText("Fim")) as HTMLInputElement;
    expect(fim.value).toBe("2026-12-24T10:00");
    fireEvent.change(fim, { target: { value: "2026-12-24T23:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ fim: "2026-12-25T02:30:00.000Z" });
  });

  it("ExcluirConfirma: excluir pede confirmação e manda DELETE", async () => {
    const { fetchFn, chamadas } = servidorTarefas({ "DELETE /tarefas/t1": () => new Response(null, { status: 204 }) });
    const { router } = await abrir(fetchFn);
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(true));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("MoverSetorOuPai: trocar o setor manda {setor_id}; escolher pai manda {pai_id}", async () => {
    const { fetchFn, chamadas } = servidorTarefas(
      {
        "POST /tarefas/t1/mover": () => resposta(200, tarefaBase()),
        "GET /setores/s2/arvore": () => resposta(200, [{ tarefa: tarefaBase({ id: "p9", codigo: "PES-9", nome: "Destino", setor_id: "s2" }), filhos: [] }]),
      },
      tarefaBase({ tem_filhos: false }),
    );
    await abrir(fetchFn);
    fireEvent.click(await screen.findByRole("button", { name: "Mover" }));
    let dialogo = await screen.findByRole("dialog", { name: "Mover tarefa" });
    await within(dialogo).findByRole("option", { name: "Pessoal" });
    fireEvent.change(within(dialogo).getByLabelText("Área de destino"), { target: { value: "s2" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(chamadas.filter((c) => c.url.endsWith("/mover"))).toHaveLength(1));
    expect(JSON.parse(chamadas.find((c) => c.url.endsWith("/mover"))!.corpo)).toEqual({ setor_id: "s2" });

    fireEvent.click(await screen.findByRole("button", { name: "Mover" }));
    dialogo = await screen.findByRole("dialog", { name: "Mover tarefa" });
    await within(dialogo).findByRole("option", { name: "Pessoal" });
    fireEvent.change(within(dialogo).getByLabelText("Área de destino"), { target: { value: "s2" } });
    const opcao = await within(dialogo).findByRole("option", { name: /PES-9 · Destino/ });
    fireEvent.change(within(dialogo).getByLabelText("Novo pai"), { target: { value: (opcao as HTMLOptionElement).value } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(chamadas.filter((c) => c.url.endsWith("/mover"))).toHaveLength(2));
    expect(JSON.parse(chamadas.filter((c) => c.url.endsWith("/mover"))[1]!.corpo)).toEqual({ pai_id: "p9" });
  });

  it("EdicaoOfflineSoLeitura: offline, os campos ficam desabilitados e o aviso aparece", async () => {
    const { fetchFn } = servidorTarefas();
    const { banco } = await abrir(fetchFn);
    await screen.findByLabelText("Nome");
    await waitFor(async () => expect(await new Cache(banco).ler("tarefa:t1")).not.toBeNull());
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const semRede = vi.fn(async () => {
      throw new TypeError("offline");
    }) as unknown as typeof fetch;
    await abrir(semRede, banco);
    const nome = (await screen.findByLabelText("Nome")) as HTMLInputElement;
    expect(nome.value).toBe("Pai");
    expect(nome.matches(":disabled")).toBe(true);
    expect(screen.getByLabelText("Descrição").matches(":disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Salvar" }).matches(":disabled")).toBe(true);
    expect(screen.getAllByText(/sem conexão/i).length).toBeGreaterThan(0);
  });

  it("PilulaNoDetalhe: o topo mostra a prioridade na cor certa", async () => {
    const { fetchFn } = servidorTarefas({});
    await abrir(fetchFn);
    await screen.findByLabelText("Fim");
    const pilula = document.querySelector<HTMLElement>("header .pilula")!;
    expect(pilula.textContent).toBe("Média");
    expect(pilula.style.background).toBe("rgb(31, 79, 224)");
  });

  it("DestinoLembreteDesconectado: Google desabilitado com dica quando a integração não está conectada", async () => {
    const { fetchFn } = servidorTarefas();
    await abrir(fetchFn);
    const grupo = await screen.findByRole("radiogroup", { name: "Avisar no" });
    expect((within(grupo).getByRole("radio", { name: "App" }) as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect((within(grupo).getByRole("radio", { name: "Google" }) as HTMLInputElement).disabled).toBe(true));
    expect(screen.getByText("Conecte o Google Agenda nas Configurações.")).toBeTruthy();
  });

  it("DestinoLembreteEnvia: conectado, escolher Ambos manda lembrete_destino", async () => {
    const { fetchFn, chamadas } = servidorTarefas({
      "GET /integracoes/google": () => resposta(200, { configurada: true, conectada: true, revogada: false }),
      "PATCH /tarefas/t1": () => resposta(200, tarefaBase({ lembrete_destino: "ambos" })),
    });
    await abrir(fetchFn);
    const grupo = await screen.findByRole("radiogroup", { name: "Avisar no" });
    await waitFor(() => expect((within(grupo).getByRole("radio", { name: "Ambos" }) as HTMLInputElement).disabled).toBe(false));
    fireEvent.click(within(grupo).getByRole("radio", { name: "Ambos" }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(patches(chamadas)).toHaveLength(1));
    expect(JSON.parse(patches(chamadas)[0]!.corpo)).toEqual({ lembrete_destino: "ambos" });
  });

  it("DestinoSemLembrete: sem lembrete o seletor some", async () => {
    const { fetchFn } = servidorTarefas();
    await abrir(fetchFn);
    fireEvent.change(await screen.findByLabelText("Lembrete (minutos antes)"), { target: { value: "" } });
    expect(screen.queryByRole("radiogroup", { name: "Avisar no" })).toBeNull();
  });
});
