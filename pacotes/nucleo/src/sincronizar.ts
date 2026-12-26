import type { Cache, Fila, ItemFila, FonteRede, ResultadoEnvio } from "@dion/offline";
import { mapearErro, mapearResposta } from "@dion/offline";
import { ErroApi, exigir, type criarCliente } from "@dion/api";

export type Cliente = ReturnType<typeof criarCliente>;

export const INTERVALO_SINCRONIZACAO_MS = 60_000;

export function criarEnviar(cliente: Cliente) {
  return async (item: ItemFila): Promise<ResultadoEnvio> => {
    try {
      const header = { "Idempotency-Key": item.chave };
      const alvo = item.alvo ?? { data: "" };
      const marca = { params: { header, path: { id: alvo.rotinaId ?? "", data: alvo.data } } };
      const r =
        item.tipo === "criar_tarefa"
          ? await cliente.POST("/tarefas", { params: { header }, body: item.corpo as never })
          : item.tipo === "marcar_rotina"
            ? await cliente.PUT("/rotinas/{id}/marcas/{data}", marca)
            : item.tipo === "desmarcar_rotina"
              ? await cliente.DELETE("/rotinas/{id}/marcas/{data}", marca)
              : await cliente.PUT("/tarefas/{id}/ocorrencias/{data}", {
                  params: { header, path: { id: alvo.tarefaId ?? "", data: alvo.data } },
                  body: item.corpo as never,
                });
      if (r.response.status === 401) return "repetir";
      return mapearResposta(r.response.status, r.error);
    } catch (e) {
      if (e instanceof ErroApi && e.status === 401) return "repetir";
      return mapearErro(e);
    }
  };
}

export type AoEnviar = (info: { aposReconexao: boolean }) => Promise<unknown> | unknown;

type Dependencias = {
  fila: Pick<Fila, "esvaziar" | "listar">;
  rede: FonteRede;
  aoEnviar: AoEnviar;
  intervaloMs?: number;
};

export type Sincronizacao = { parar: () => void; agora: () => Promise<void>; emCurso: () => Promise<unknown> };

export async function garantirDono(cliente: Cliente, cache: Cache, fila: Pick<Fila, "limparTudo">): Promise<void> {
  const epoca = cache.epoca();
  const eu = exigir(await cliente.GET("/eu"));
  if (!eu.id) throw new Error("usuário sem id");
  // Cache limpo no meio (logout): não regravar o dono.
  if (cache.epoca() !== epoca) return;
  const atual = (await cache.ler<string>("dono"))?.valor;
  if (atual && atual !== eu.id) await Promise.all([fila.limparTudo(), cache.limparTudo()]);
  await cache.gravar("dono", eu.id);
}

export function iniciarSincronizacao({ fila, rede, aoEnviar, intervaloMs = INTERVALO_SINCRONIZACAO_MS }: Dependencias): Sincronizacao {
  let ativo = true;
  let relogio: ReturnType<typeof setInterval> | null = null;
  let voo: Promise<unknown> = Promise.resolve();

  const sincronizar = async (aposReconexao: boolean) => {
    if (!ativo || !rede.online()) return;
    const p = fila.esvaziar();
    voo = p.catch(() => undefined);
    const resumo = await p.catch(() => null);
    if (!ativo) return;
    if (aposReconexao || (resumo && resumo.enviados > 0)) await Promise.resolve(aoEnviar({ aposReconexao })).catch(() => undefined);
  };

  const armar = () => {
    if (relogio) return;
    relogio = setInterval(() => {
      void fila.listar().then((itens) => {
        if (itens.some((i) => !i.erro)) void sincronizar(false);
      });
    }, intervaloMs);
  };
  const desarmar = () => {
    if (relogio) clearInterval(relogio);
    relogio = null;
  };

  const cancelarRede = rede.aoMudar((online) => {
    if (online) {
      armar();
      void sincronizar(true);
    } else desarmar();
  });
  if (rede.online()) {
    armar();
    void sincronizar(false);
  }

  return {
    parar: () => {
      ativo = false;
      desarmar();
      cancelarRede();
    },
    agora: () => sincronizar(false),
    emCurso: () => voo,
  };
}
