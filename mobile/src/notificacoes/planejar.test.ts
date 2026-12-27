import { planejar, coletarEntrada, type Entrada } from "./planejar";
import { Cache } from "@dion/offline";
import { abrirArmazemSqlite } from "../adaptadores/sqlite";

const SP = "America/Sao_Paulo";
const item = (nome: string, id = nome) => ({ tarefa_id: id, codigo: `C-${nome}`, nome }) as Entrada["diasDoMes"][string][number];

function base(parcial: Partial<Entrada> = {}): Entrada {
  return {
    agora: new Date("2026-12-24T12:00:00Z"),
    fuso: SP,
    preferencias: { resumo_ativo: true, resumo_horario: "07:00" },
    diasDoMes: {},
    tarefasComLembrete: [],
    ...parcial,
  };
}

describe("planejar", () => {
  test("a suíte roda com o aparelho em UTC", () => {
    expect(process.env.TZ).toBe("UTC");
    expect(new Date("2026-12-24T12:00:00Z").getTimezoneOffset()).toBe(0);
  });

  test("ResumoNoFuso", () => {
    const p = planejar(base()).filter((x) => x.id.startsWith("resumo:"));
    expect(p).toHaveLength(7);
    expect(p[0]!.id).toBe("resumo:2026-12-25");
    expect(p[0]!.quando.toISOString()).toBe("2026-12-25T10:00:00.000Z");
    expect(p[6]!.id).toBe("resumo:2026-12-31");
    expect(p[0]!.titulo).toBe("Hoje no Dion");
  });

  test("ResumoNoFuso inclui hoje se o horário ainda não passou", () => {
    const p = planejar(base({ agora: new Date("2026-12-24T09:00:00Z") }));
    expect(p[0]!.id).toBe("resumo:2026-12-24");
    expect(p).toHaveLength(7);
  });

  test("ResumoConteudo", () => {
    const p = planejar(base({ diasDoMes: { "2026-12-25": ["A", "B", "C", "D"].map((n) => item(n)) } }));
    expect(p[0]!.corpo).toBe("4 tarefas: A, B, C…");
    expect(p[1]!.corpo).toBe("Nada agendado para hoje.");
  });

  test("ResumoDesativado", () => {
    expect(planejar(base({ preferencias: { resumo_ativo: false, resumo_horario: "07:00" } }))).toHaveLength(0);
  });

  test("Lembrete", () => {
    const p = planejar(
      base({
        preferencias: { resumo_ativo: false, resumo_horario: "07:00" },
        tarefasComLembrete: [
          { id: "t1", nome: "Dentista", codigo: "SA-1", inicio: "2026-12-25T22:00:00Z", lembrete_minutos_antes: 30 },
          { id: "t2", nome: "Passou", codigo: "SA-2", inicio: "2026-12-24T12:10:00Z", lembrete_minutos_antes: 30 },
          { id: "t3", nome: "Longe", codigo: "SA-3", inicio: "2027-01-10T12:00:00Z", lembrete_minutos_antes: 0 },
        ],
      }),
    );
    expect(p).toEqual([{ id: "lembrete:t1", quando: new Date("2026-12-25T21:30:00Z"), titulo: "Lembrete", corpo: "Dentista" }]);
  });
});

describe("coletarEntrada", () => {
  test("lê preferências, meses e lembretes dos itens do calendário em cache", async () => {
    const cache = new Cache(await abrirArmazemSqlite("n1.db"));
    const it = (nome: string, id: string, extra: object) => ({ ...item(nome, id), atrasada: false, ocorrencia: null, ...extra });
    await cache.gravar("preferencias", { fuso: SP, resumo_ativo: true, resumo_horario: "07:00", tema: "sistema" });
    await cache.gravar("mes:2026-12", [
      { data: "2026-12-29", itens: [
        it("A", "t1", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 30 }),
        it("SemLembrete", "t3", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: null }),
        it("Atrasada", "t4", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 5, atrasada: true }),
        it("Feita", "t5", { inicio: "2026-12-29T11:00:00Z", lembrete_minutos_antes: 5, ocorrencia: "feita" }),
        it("SoGoogle", "t7", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 5, lembrete_destino: "google" }),
        it("Ambos", "t8", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 5, lembrete_destino: "ambos" }),
      ] },
      { data: "2026-12-30", itens: [
        it("A", "t1", { inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 30 }),
        it("Remédio", "t6", { inicio: "2026-12-30T11:00:00Z", lembrete_minutos_antes: 5, ocorrencia: "pendente" }),
      ] },
    ]);
    await cache.gravar("mes:2027-01", [{ data: "2027-01-01", itens: [it("B", "t2", { inicio: null, lembrete_minutos_antes: 10 })] }]);
    const e = await coletarEntrada(cache, new Date("2026-12-28T12:00:00Z"));
    expect(e!.fuso).toBe(SP);
    expect(Object.keys(e!.diasDoMes).sort()).toEqual(["2026-12-29", "2026-12-30", "2027-01-01"]);
    expect(e!.tarefasComLembrete).toEqual([
      { id: "t1", nome: "A", codigo: "C-A", inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 30 },
      { id: "t8", nome: "Ambos", codigo: "C-Ambos", inicio: "2026-12-29T22:00:00Z", lembrete_minutos_antes: 5 },
      { id: "t6:2026-12-30", nome: "Remédio", codigo: "C-Remédio", inicio: "2026-12-30T11:00:00Z", lembrete_minutos_antes: 5 },
    ]);
  });

  test("sem preferências no cache → null", async () => {
    const cache = new Cache(await abrirArmazemSqlite("n2.db"));
    expect(await coletarEntrada(cache, new Date())).toBeNull();
  });
});

describe("planejar rotinas", () => {
  const rotina = (o: Record<string, unknown> = {}) =>
    ({ id: "r1", nome: "Beba água", icone: "cup-water", cor: null, frase: "Um copo", dias_semana: [1, 3], horarios: ["08:00", "15:00"],
      ativa: true, ordem: 1, sequencia: 0, feita_hoje: false, prevista_hoje: false, ...o }) as NonNullable<Entrada["rotinas"]>[number];
  const so = (e: Entrada) => planejar(e).filter((x) => x.id.startsWith("rotina:"));

  test("RotinaSoNosDiasPrevistos: cada horário nos dias da semana, no fuso", () => {
    // 2026-12-24 é quinta; nos 7 dias seguintes há segunda 28 e quarta 30.
    const p = so(base({ preferencias: { resumo_ativo: false, resumo_horario: "07:00" }, rotinas: [rotina()] }));
    expect(p.map((x) => x.id)).toEqual([
      "rotina:r1:2026-12-28:08:00", "rotina:r1:2026-12-28:15:00", "rotina:r1:2026-12-30:08:00", "rotina:r1:2026-12-30:15:00",
    ]);
    expect(p[0]!.quando.toISOString()).toBe("2026-12-28T11:00:00.000Z");
    expect(p[0]).toMatchObject({ titulo: "Beba água", corpo: "Um copo" });
  });

  test("RotinaInativaOuFeitaHoje: inativa não avisa; feita hoje pula só os horários de hoje", () => {
    expect(so(base({ rotinas: [rotina({ ativa: false })] }))).toHaveLength(0);
    const todos = [0, 1, 2, 3, 4, 5, 6];
    const p = so(base({ agora: new Date("2026-12-24T09:00:00Z"), rotinas: [rotina({ dias_semana: todos, horarios: ["10:00"], feita_hoje: true })] }));
    expect(p[0]!.id).toBe("rotina:r1:2026-12-25:10:00");
    const q = so(base({ agora: new Date("2026-12-24T09:00:00Z"), rotinas: [rotina({ dias_semana: todos, horarios: ["10:00"] })] }));
    expect(q[0]!.id).toBe("rotina:r1:2026-12-24:10:00");
  });

  test("RotinaSemFrase usa um corpo padrão", () => {
    expect(so(base({ rotinas: [rotina({ frase: "" })] }))[0]!.corpo).toBe("Hora da rotina.");
  });

  test("ColetarRotinasDoCache", async () => {
    const cache = new Cache(await abrirArmazemSqlite());
    await cache.gravar("preferencias", { fuso: SP, resumo_ativo: false, resumo_horario: "07:00", tema: "sistema" });
    await cache.gravar("rotinas", [rotina()]);
    const e = await coletarEntrada(cache, new Date("2026-12-24T12:00:00Z"));
    expect(e!.rotinas).toHaveLength(1);
  });
});

describe("sugestão da IA no resumo", () => {
  test("ResumoComSugestao: só o resumo do dia da sugestão ganha o trecho", () => {
    const p = planejar(base({
      agora: new Date("2026-12-24T09:00:00Z"),
      diasDoMes: { "2026-12-24": [item("A"), item("B"), item("C")] },
      sugestao: { data: "2026-12-24", titulo: "Revisar Cálculo" },
    })).filter((x) => x.id.startsWith("resumo:"));
    expect(p[0]!.id).toBe("resumo:2026-12-24");
    expect(p[0]!.corpo).toBe("3 tarefas: A, B, C · Sugestão: Revisar Cálculo");
    expect(p[1]!.corpo).toBe("Nada agendado para hoje.");
  });

  test("coletarEntrada usa a primeira recomendação do cache só se for de hoje", async () => {
    const cache = new Cache(await abrirArmazemSqlite("n3.db"));
    await cache.gravar("preferencias", { fuso: SP, resumo_ativo: true, resumo_horario: "07:00", tema: "sistema" });
    const rec = (titulo: string) => ({ id: titulo, ordem: 1, titulo, motivo: "m", tarefa_id: null });
    await cache.gravar("recomendacoes", { data: "2026-12-28", itens: [rec("Primeira"), rec("Segunda")] });
    expect((await coletarEntrada(cache, new Date("2026-12-28T09:00:00Z")))!.sugestao).toEqual({ data: "2026-12-28", titulo: "Primeira" });
    expect((await coletarEntrada(cache, new Date("2026-12-29T09:00:00Z")))!.sugestao).toBeUndefined();
  });
});
