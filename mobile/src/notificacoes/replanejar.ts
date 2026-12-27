import type { QueryClient } from "@tanstack/react-query";
import type { Cache } from "@dion/offline";
import { agendar as agendarPadrao } from "./agendar";
import { coletarEntrada, planejar } from "./planejar";

const CHAVES = new Set(["hoje", "mes", "preferencias", "rotinas", "recomendacoes"]);

type Opcoes = { agendar?: typeof agendarPadrao; agora?: () => Date };

export function iniciarNotificacoes(
  { cache, queryClient }: { cache: Cache; queryClient: QueryClient },
  { agendar = agendarPadrao, agora = () => new Date() }: Opcoes = {},
): { parar: () => void; emCurso: () => Promise<void> } {
  let ativo = true;
  let rodando: Promise<void> | null = null;
  let pendente = false;

  const rodar = async () => {
    const epoca = cache.epoca();
    const e = await coletarEntrada(cache, agora());
    if (ativo && e && cache.epoca() === epoca) await agendar(planejar(e));
  };
  const replanejar = () => {
    if (!ativo) return;
    if (rodando) {
      pendente = true;
      return;
    }
    rodando = rodar()
      .catch((x) => console.error("falha ao agendar notificações", x))
      .finally(() => {
        rodando = null;
        if (pendente) {
          pendente = false;
          replanejar();
        }
      });
  };

  replanejar();
  const cancelar = queryClient.getQueryCache().subscribe((ev) => {
    if (ev.type === "updated" && ev.action.type === "success" && CHAVES.has(String(ev.query.queryKey[0]))) replanejar();
  });
  return {
    parar: () => {
      ativo = false;
      cancelar();
    },
    emCurso: async () => {
      await rodando;
    },
  };
}
