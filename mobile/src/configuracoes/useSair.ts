import { useRouter } from "expo-router";
import { useDion } from "../contexto";
import { cancelarNotificacoesDoDion } from "../notificacoes/agendar";
import { aplicarTema } from "../tema";

export function useSair() {
  const { sessao, cache, fila, queryClient, marcarAnonimo, encerrarSincronizacao } = useDion();
  const router = useRouter();
  return async (depois?: () => Promise<void>) => {
    await sessao.sair().catch(() => undefined);
    await encerrarSincronizacao();
    await queryClient.cancelQueries();
    const limpezas = await Promise.allSettled([cache.limparTudo(), fila.limparTudo(), cancelarNotificacoesDoDion()]);
    if (limpezas.some((l) => l.status === "rejected")) console.error("falha ao apagar os dados locais no logout");
    aplicarTema("sistema");
    try {
      await depois?.();
    } finally {
      marcarAnonimo();
      router.replace("/entrar");
      queryClient.clear();
    }
  };
}
