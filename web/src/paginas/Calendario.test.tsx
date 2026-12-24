import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { armazenamentoFalso, montar, resposta, simularLargura } from "../testes/montar";

const item = (o: Record<string, unknown>): Record<string, unknown> => ({
  tarefa_id: "t0", codigo: "ACT-1", nome: "Tarefa", caminho: [], setor_id: "s1", setor_nome: "Setor",
  setor_cor: null, prioridade: "media", dia_inteiro: true, hora: null, hora_fim: null,
  dia_do_prazo: true, atrasada: false, ocorrencia: null, progresso: 0, ...o,
});

const MES = [
  { data: "2026-12-07", itens: [item({ tarefa_id: "a", codigo: "ACT-9", nome: "Revisar agenda", setor_id: "s1" }), item({ tarefa_id: "b", codigo: "FAC-3", nome: "Estudar integrais", setor_id: "s2", hora: "19:00", dia_inteiro: false })] },
  { data: "2026-12-09", itens: [item({ tarefa_id: "c", codigo: "ACT-10", nome: "Outra do dia 9" })] },
];

const estado = { semRede: false };

function fetchFalso() {
  estado.semRede = false;
  return vi.fn(async (entrada: Request | string) => {
    if (estado.semRede) throw new TypeError("offline");
    const req = typeof entrada === "string" ? new Request(entrada) : entrada;
    const chave = `${req.method} ${new URL(req.url).pathname.replace("/api/v1", "")}`;
    if (chave.endsWith("/auth/renovar")) return resposta(200, { acesso: "a", renovacao: "r" });
    if (chave === "GET /calendario/mes/2026/12") return resposta(200, MES);
    if (chave === "GET /preferencias") return resposta(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (chave === "GET /setores") return resposta(200, [{ id: "s1", nome: "Activit", prefixo: "ACT", cor: null }, { id: "s2", nome: "Faculdade", prefixo: "FAC", cor: "#0EA5A4" }]);
    return resposta(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function abrir(agora = "2026-12-24T15:00:00Z", titulo = "Dezembro 2026") {
  simularLargura(1200);
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(agora) });
  await montar("/calendario", fetchFalso(), armazenamentoFalso("r0"));
  return screen.findByRole("heading", { name: titulo });
}

describe("Calendario", () => {
  it("PontosPorSetor: dia 7 tem 2 pontos com as cores dos setores", async () => {
    await abrir();
    const dia = await screen.findByRole("button", { name: /, 7 de dezembro/ });
    await within(dia).findAllByTestId("ponto");
    const pontos = within(dia).getAllByTestId("ponto");
    expect(pontos.map((p) => (p as HTMLElement).style.backgroundColor)).toEqual(["rgb(31, 79, 224)", "rgb(14, 165, 164)"]);
    expect(screen.getAllByText("S").length).toBeGreaterThan(0);
  });

  it("SelecionarDia: clicar no dia 7 mostra a lista do dia 7", async () => {
    await abrir();
    const dia = await screen.findByRole("button", { name: /, 7 de dezembro/ });
    await within(dia).findAllByTestId("ponto");
    expect(screen.queryByText("Revisar agenda")).toBeNull();
    fireEvent.click(dia);
    expect(await screen.findByText("Revisar agenda")).toBeTruthy();
    expect(screen.getByText("Estudar integrais")).toBeTruthy();
    expect(dia.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("Outra do dia 9")).toBeNull();
  });

  it("hoje fica destacado e selecionado por padrão", async () => {
    await abrir();
    const hoje = await screen.findByRole("button", { name: /, 24 de dezembro/ });
    expect(hoje.getAttribute("aria-pressed")).toBe("true");
    expect(hoje.className).toContain("hoje");
  });

  it("mês inicial e hoje vêm do fuso das preferências, não do navegador", async () => {
    const original = Intl.DateTimeFormat.prototype.resolvedOptions;
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
      return { ...original.call(this), timeZone: "UTC" };
    });
    await abrir("2027-01-01T01:00:00Z");
    const dia31 = await screen.findByRole("button", { name: /, 31 de dezembro/ });
    expect(dia31.className).toContain("hoje");
  });

  it("offline, mês sem cache mostra erro no corpo e as setas voltam ao mês em cache", async () => {
    await abrir();
    await screen.findByRole("button", { name: /, 7 de dezembro/ });
    estado.semRede = true;
    fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Próximo mês" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior" }));
    expect(await screen.findByRole("heading", { name: "Dezembro 2026" })).toBeTruthy();
    expect(await screen.findByRole("button", { name: /, 7 de dezembro/ })).toBeTruthy();
  });
});
