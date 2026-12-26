import * as Notifications from "expo-notifications";
import type { Planejada } from "./planejar";
import { definirPermissao } from "./permissao";

export { estadoPermissao } from "./permissao";

export const CANAL = "dion-rotina";

export type ModuloNotificacoes = Pick<
  typeof Notifications,
  | "setNotificationChannelAsync"
  | "getPermissionsAsync"
  | "requestPermissionsAsync"
  | "getAllScheduledNotificationsAsync"
  | "cancelScheduledNotificationAsync"
  | "scheduleNotificationAsync"
>;

type Dados = { id?: unknown; quando?: unknown };
const doDion = (id: unknown): id is string => typeof id === "string" && (id.startsWith("resumo:") || id.startsWith("lembrete:") || id.startsWith("rotina:"));

async function agendadasDoDion(n: ModuloNotificacoes) {
  return (await n.getAllScheduledNotificationsAsync()).filter((r) => doDion((r.content.data as Dados | undefined)?.id));
}

async function permitir(n: ModuloNotificacoes): Promise<boolean> {
  let s = await n.getPermissionsAsync();
  if (!s.granted && s.canAskAgain !== false) s = await n.requestPermissionsAsync();
  definirPermissao(s.granted ? "concedida" : "negada");
  return s.granted;
}

export async function agendar(planejadas: Planejada[], n: ModuloNotificacoes = Notifications): Promise<{ permitido: boolean }> {
  await n.setNotificationChannelAsync(CANAL, { name: "Rotina diária", importance: Notifications.AndroidImportance.DEFAULT });
  if (planejadas.length > 0 && !(await permitir(n))) {
    await cancelarNotificacoesDoDion(n);
    return { permitido: false };
  }

  const desejadas = new Map(planejadas.map((p) => [p.id, p]));
  for (const r of await agendadasDoDion(n)) {
    const d = r.content.data as Dados;
    const p = desejadas.get(d.id as string);
    if (p && d.quando === p.quando.getTime() && r.content.title === p.titulo && r.content.body === p.corpo) desejadas.delete(p.id);
    else await n.cancelScheduledNotificationAsync(r.identifier);
  }
  for (const p of desejadas.values()) {
    await n.scheduleNotificationAsync({
      identifier: p.id,
      content: { title: p.titulo, body: p.corpo, data: { id: p.id, quando: p.quando.getTime() } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.quando, channelId: CANAL },
    });
  }
  return { permitido: true };
}

export async function cancelarNotificacoesDoDion(n: ModuloNotificacoes = Notifications): Promise<void> {
  for (const r of await agendadasDoDion(n)) await n.cancelScheduledNotificationAsync(r.identifier);
}

export function configurarExibicao(n: Pick<typeof Notifications, "setNotificationHandler"> = Notifications): void {
  n.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}
