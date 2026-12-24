import { useEffect, useSyncExternalStore } from "react";
import { useDion } from "../contexto";

export type Leitura<T> = { dados: T; desatualizado: boolean; gravadoEm?: number };

type Deps = ReturnType<typeof useDion>;

export async function lerComCache<T>(deps: Pick<Deps, "cache" | "rede">, chave: string, buscar: () => Promise<T>): Promise<Leitura<T>> {
  try {
    if (!deps.rede.online()) throw new TypeError("sem conexão");
    const dados = await buscar();
    await deps.cache.gravar(chave, dados);
    return { dados, desatualizado: false };
  } catch (e) {
    const guardado = await deps.cache.ler<T>(chave);
    if (!guardado) throw e;
    return { dados: guardado.valor, desatualizado: true, gravadoEm: guardado.gravadoEm };
  }
}

export function useOnline(): boolean {
  const { rede } = useDion();
  return useSyncExternalStore(
    (avisar) => rede.aoMudar(avisar),
    () => rede.online(),
  );
}

export function useRefazerAoMudarRede(chave: string) {
  const { rede, queryClient } = useDion();
  useEffect(() => rede.aoMudar(() => void queryClient.invalidateQueries({ queryKey: [chave] })), [rede, queryClient, chave]);
}
