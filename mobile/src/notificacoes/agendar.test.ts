import { agendar, cancelarNotificacoesDoDion, estadoPermissao, type ModuloNotificacoes } from "./agendar";
import type { Planejada } from "./planejar";

function falso(concedida = true) {
  const agendadas = new Map<string, { identifier: string; content: { title: string; body: string; data: Record<string, unknown> }; trigger: unknown }>();
  let n = 0;
  const canais: string[] = [];
  const m = {
    setNotificationChannelAsync: jest.fn(async (id: string) => {
      canais.push(id);
      return null;
    }),
    getPermissionsAsync: jest.fn(async () => ({ granted: concedida, canAskAgain: false })),
    requestPermissionsAsync: jest.fn(async () => ({ granted: concedida })),
    getAllScheduledNotificationsAsync: jest.fn(async () => [...agendadas.values()]),
    cancelScheduledNotificationAsync: jest.fn(async (id: string) => void agendadas.delete(id)),
    scheduleNotificationAsync: jest.fn(async (r: { identifier?: string; content: any; trigger: any }) => {
      const id = r.identifier ?? `x${n++}`;
      agendadas.set(id, { identifier: id, content: r.content, trigger: r.trigger });
      return id;
    }),
  };
  return { m: m as unknown as ModuloNotificacoes & typeof m, agendadas, canais };
}

const sete = (hora: string): Planejada[] =>
  Array.from({ length: 7 }, (_, i) => ({
    id: `resumo:2026-12-${25 + i}`,
    quando: new Date(`2026-12-${25 + i}T${hora}:00-03:00`),
    titulo: "Hoje no Dion",
    corpo: "Nada agendado para hoje.",
  }));

describe("agendar", () => {
  test("SemDuplicar", async () => {
    const { m, agendadas, canais } = falso();
    for (let i = 0; i < 3; i++) await agendar(sete("07:00"), m);
    expect(agendadas.size).toBe(7);
    expect(m.scheduleNotificationAsync).toHaveBeenCalledTimes(7);
    expect(canais).toContain("dion-rotina");
    const r = m.scheduleNotificationAsync.mock.calls[0]![0] as any;
    expect(r.trigger).toEqual({ type: "date", date: sete("07:00")[0]!.quando, channelId: "dion-rotina" });
    expect(r.content.data.id).toBe("resumo:2026-12-25");
  });

  test("Replanejar", async () => {
    const { m, agendadas } = falso();
    await agendar(sete("07:00"), m);
    await agendar(sete("06:30"), m);
    expect(m.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(7);
    expect(m.scheduleNotificationAsync).toHaveBeenCalledTimes(14);
    expect(agendadas.size).toBe(7);
    expect([...agendadas.values()].every((a) => (a.trigger as any).date.toISOString().endsWith("09:30:00.000Z"))).toBe(true);
  });

  test("cancela só os do Dion que saíram do plano", async () => {
    const { m, agendadas } = falso();
    agendadas.set("outro", { identifier: "outro", content: { title: "", body: "", data: { id: "alheio" } }, trigger: null });
    await agendar(sete("07:00"), m);
    await agendar(sete("07:00").slice(0, 5), m);
    expect(agendadas.size).toBe(6);
    expect(agendadas.has("outro")).toBe(true);
  });

  test("PermissaoNegada", async () => {
    const { m, agendadas } = falso(false);
    const r = await agendar(sete("07:00"), m);
    expect(r).toEqual({ permitido: false });
    expect(agendadas.size).toBe(0);
    expect(estadoPermissao()).toBe("negada");
  });

  test("cria o canal antes de pedir a permissão", async () => {
    const { m } = falso();
    m.getPermissionsAsync.mockResolvedValueOnce({ granted: false, canAskAgain: true });
    await agendar(sete("07:00"), m);
    expect(m.requestPermissionsAsync).toHaveBeenCalled();
    expect(m.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(m.getPermissionsAsync.mock.invocationCallOrder[0]!);
    expect(m.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(m.requestPermissionsAsync.mock.invocationCallOrder[0]!);
  });

  test("PermissaoNegada cancela os agendamentos antigos do Dion", async () => {
    const { m, agendadas } = falso();
    await agendar(sete("07:00"), m);
    m.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await agendar(sete("07:00"), m)).toEqual({ permitido: false });
    expect(agendadas.size).toBe(0);
  });

  test("plano vazio não pede permissão", async () => {
    const { m } = falso();
    await agendar([], m);
    expect(m.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(m.getPermissionsAsync).not.toHaveBeenCalled();
  });

  test("cancelarNotificacoesDoDion", async () => {
    const { m, agendadas } = falso();
    await agendar(sete("07:00"), m);
    agendadas.set("outro", { identifier: "outro", content: { title: "", body: "", data: {} }, trigger: null });
    await cancelarNotificacoesDoDion(m);
    expect([...agendadas.keys()]).toEqual(["outro"]);
  });

  test("RotinaEhDoDion: aviso de rotina é reconhecido e cancelado quando some do plano", async () => {
    const { m, agendadas } = falso();
    const rotina = { id: "rotina:r1:2026-12-28:08:00", quando: new Date("2099-12-28T11:00:00Z"), titulo: "Água", corpo: "Um copo" };
    await agendar([rotina], m);
    expect([...agendadas.keys()]).toEqual([rotina.id]);
    await agendar(sete("07:00"), m);
    expect(agendadas.has(rotina.id)).toBe(false);
  });
});
