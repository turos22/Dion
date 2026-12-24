import { useEffect, useSyncExternalStore } from "react";
import { useDion } from "../contexto";

export type Leitura<T> = { dados: T; desatualizado: boolean; gravadoEm?: number };

type Deps = ReturnType<typeof useDion>;

export async function lerComCache<T>(deps: Pick<Deps, "cache" | "rede">, chave: string, buscar: () => Promise<T>): Promise<Leitura<T>> {
  let dados: T;
  const epoca = deps.cache.epoca();
  try {
    if (!deps.rede.online()) throw new TypeError("sem conexão");
    dados = await buscar();
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    const guardado = await deps.cache.ler<T>(chave);
    if (!guardado) throw e;
    return { dados: guardado.valor, desatualizado: true, gravadoEm: guardado.gravadoEm };
  }
  await deps.cache.gravar(chave, dados, epoca).catch(() => undefined);
  return { dados, desatualizado: false };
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
  useEffect(
    () =>
      rede.aoMudar((online) => {
        if (!online) void queryClient.invalidateQueries({ queryKey: [chave] });
      }),
    [rede, queryClient, chave],
  );
}
