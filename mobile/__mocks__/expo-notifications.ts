type Pedido = { identifier: string; content: { title?: string; body?: string; data?: Record<string, unknown> }; trigger: unknown };
const agendadas = new Map<string, Pedido>();
let n = 0;

export const AndroidImportance = { DEFAULT: 3 };
export const SchedulableTriggerInputTypes = { DATE: "date" };
export function setNotificationHandler() {}
export async function setNotificationChannelAsync() {
  return null;
}
export async function getPermissionsAsync() {
  return { granted: true, canAskAgain: true };
}
export async function requestPermissionsAsync() {
  return { granted: true, canAskAgain: true };
}
export async function getAllScheduledNotificationsAsync() {
  return [...agendadas.values()];
}
export async function cancelScheduledNotificationAsync(id: string) {
  agendadas.delete(id);
}
export async function scheduleNotificationAsync(r: { identifier?: string } & Omit<Pedido, "identifier">) {
  const identifier = r.identifier ?? `n${n++}`;
  agendadas.set(identifier, { ...r, identifier });
  return identifier;
}
export function __limpar() {
  agendadas.clear();
}
