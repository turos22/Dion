const valores = new Map<string, string>();
export async function getItemAsync(k: string) {
  return valores.get(k) ?? null;
}
export async function setItemAsync(k: string, v: string) {
  valores.set(k, v);
}
export async function deleteItemAsync(k: string) {
  valores.delete(k);
}
export function __limpar() {
  valores.clear();
}
