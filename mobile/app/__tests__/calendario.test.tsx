import { cleanup, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { gravarUrlServidor } from "../../src/config";
import { rotas } from "../../testes/rotas";

const item = (o: Record<string, unknown>): Record<string, unknown> => ({
  tarefa_id: "t0", codigo: "ACT-1", nome: "Tarefa", caminho: [], setor_id: "s1", setor_nome: "Setor",
  setor_cor: null, prioridade: "media", dia_inteiro: true, hora: null, hora_fim: null,
  dia_do_prazo: true, atrasada: false, ocorrencia: null, progresso: 0, ...o,
});

const MES = [
  { data: "2026-12-07", itens: [item({ tarefa_id: "a", codigo: "ACT-9", nome: "Revisar agenda", setor_id: "s1" }), item({ tarefa_id: "b", codigo: "FAC-3", nome: "Estudar integrais", setor_id: "s2", hora: "19:00", dia_inteiro: false })] },
  { data: "2026-12-09", itens: [item({ tarefa_id: "c", codigo: "ACT-10", nome: "Outra do dia 9" })] },
  { data: "2026-12-10", itens: ["s1", "s2", "s3", "s4"].map((s, n) => item({ tarefa_id: `m${n}`, nome: `Muitas ${n}`, setor_id: s })) },
];

const SETORES = [
  { id: "s1", nome: "Activit", prefixo: "ACT", cor: null },
  { id: "s2", nome: "Faculdade", prefixo: "FAC", cor: "#0EA5A4" },
  { id: "s3", nome: "C", prefixo: "CCC", cor: "#111111" },
  { id: "s4", nome: "D", prefixo: "DDD", cor: "#222222" },
];

const json = (status: number, corpo: unknown) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

const estado = { semRede: false };

function servidor() {
  estado.semRede = false;
  globalThis.fetch = jest.fn((entrada: Request | string) => {
    if (estado.semRede) return Promise.reject(new TypeError("offline"));
    const url = typeof entrada === "string" ? entrada : entrada.url;
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/eu") return json(200, { id: "u1", email: "a@b.com" });
    if (caminho === "/calendario/mes/2026/12") return json(200, MES);
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (caminho === "/setores") return json(200, SETORES);
    if (caminho === "/tarefas/a/concluir") return json(200, { id: "a" });
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
}

const DateReal = Date;

function fixarRelogio(agora: string) {
  const ms = new DateReal(agora).getTime();
  class DateFixa extends DateReal {
    constructor(...args: unknown[]) {
      super(...((args.length ? args : [ms]) as [number]));
    }
    static override now() {
      return ms;
    }
  }
  globalThis.Date = DateFixa as unknown as DateConstructor;
}

async function abrir(agora = "2026-12-24T15:00:00Z") {
  fixarRelogio(agora);
  servidor();
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  const todas = { ...rotas(), "(abas)/calendario": require("../(abas)/calendario") };
  return renderRouter(todas, { initialUrl: "/calendario" });
}

afterEach(async () => {
  await cleanup();
  globalThis.Date = DateReal;
  jest.restoreAllMocks();
});

describe("Calendario", () => {
  it("HojeNoFusoDasPreferencias: relógio em 2027-01-01T01:00Z abre Dezembro 2026 com o 31 destacado", async () => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    jest.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: "UTC" };
    });
    await abrir("2027-01-01T01:00:00Z");
    expect(await screen.findByRole("header", { name: "Dezembro 2026" })).toBeTruthy();
    const dia31 = await screen.findByRole("button", { name: /, 31 de dezembro/ });
    expect(dia31.props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId("hoje")).toBe(dia31);
  });

  it("PontosPorSetor: dia 7 tem 2 pontos com as cores; dia 10 tem 3 e o mais", async () => {
    await abrir();
    const dia = await screen.findByRole("button", { name: /, 7 de dezembro/ });
    await waitFor(() => expect(within(dia).getAllByTestId("ponto")).toHaveLength(2));
    expect(within(dia).getAllByTestId("ponto").map((p) => p.props.style.backgroundColor)).toEqual(["#1F4FE0", "#0EA5A4"]);
    const dia10 = screen.getByRole("button", { name: /, 10 de dezembro/ });
    await waitFor(() => expect(within(dia10).getAllByTestId("ponto")).toHaveLength(3));
    expect(within(dia10).getByText("+")).toBeTruthy();
    await fireEvent.press(dia);
    expect(await screen.findByText("Revisar agenda")).toBeTruthy();
    expect(screen.getByText("Estudar integrais")).toBeTruthy();
    expect(screen.queryByText("Outra do dia 9")).toBeNull();
    expect(screen.getByRole("button", { name: /, 7 de dezembro/ }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it("OfflineMesSemCache: erro no corpo, setas visíveis e voltam ao mês em cache", async () => {
    await abrir();
    await screen.findByRole("button", { name: /, 7 de dezembro/ });
    estado.semRede = true;
    await fireEvent.press(screen.getByRole("button", { name: "Próximo mês" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Mês anterior" }));
    expect(await screen.findByRole("header", { name: "Dezembro 2026" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /, 7 de dezembro/ })).toBeTruthy();
  });

  it("CheckboxConfirma: cancelar não chama a API, confirmar conclui", async () => {
    await abrir();
    const concluir = () =>
      (globalThis.fetch as jest.Mock).mock.calls.filter(([e]) => (typeof e === "string" ? e : e.url).includes("/tarefas/a/concluir"));
    await fireEvent.press(await screen.findByRole("button", { name: /, 7 de dezembro/ }));
    await screen.findByText("Revisar agenda");
    await fireEvent.press(screen.getAllByRole("button", { name: /^concluir/i })[0]!);
    expect(await screen.findByText("Concluir Revisar agenda?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByText("Concluir Revisar agenda?")).toBeNull();
    expect(concluir()).toHaveLength(0);
    await fireEvent.press(screen.getAllByRole("button", { name: /^concluir/i })[0]!);
    await fireEvent.press(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(concluir()).toHaveLength(1));
  });
});
