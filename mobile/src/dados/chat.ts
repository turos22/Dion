import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetch as fetchExpo } from "expo/fetch";
import { ErroApi, exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerSSE } from "../chat/sse";

export type Conversa = components["schemas"]["Conversa"];
export type ConversaDetalhe = components["schemas"]["ConversaDetalhe"];
export type MensagemChat = components["schemas"]["MensagemChat"];
export type PropostaTarefa = components["schemas"]["PropostaTarefa"];
export type Reflexao = components["schemas"]["Reflexao"];

export const CHAVE_IA = ["ia"];
export const CHAVE_CONVERSAS = ["chat", "conversas"];
export const chaveConversa = (id: string) => ["chat", "conversa", id];

export const TEXTO_TETO = "Limite mensal da IA atingido.";

export function mensagemErroIA(e: unknown): string {
  const codigo = (e as { codigo?: unknown } | null)?.codigo;
  if (codigo === "teto_ia") return TEXTO_TETO;
  if (codigo === "ia_nao_configurada") return "A IA não está configurada no servidor.";
  if (codigo === "recusa" || codigo === "recusa_ia") return "A IA não pode ajudar com esse pedido.";
  if (e instanceof TypeError) return "Precisa de internet.";
  const msg = (e as { message?: unknown } | null)?.message;
  return typeof msg === "string" && msg && typeof codigo === "string" ? msg : "A IA não respondeu. Tente de novo.";
}

// A IA está ligada no servidor? Sem resposta (offline), trata como indisponível.
export function useIADisponivel(): boolean {
  const { cliente } = useDion();
  const q = useQuery({
    queryKey: CHAVE_IA,
    queryFn: async () => exigir(await cliente.GET("/ia")),
    retry: false,
    staleTime: 10 * 60 * 1000,
  });
  return q.data?.disponivel ?? false;
}

export function useConversas(ativo: boolean) {
  const { cliente } = useDion();
  return useQuery({ queryKey: CHAVE_CONVERSAS, enabled: ativo, queryFn: async () => exigir(await cliente.GET("/chat/conversas")) });
}

export function useConversa(id: string | null) {
  const { cliente } = useDion();
  return useQuery({
    queryKey: chaveConversa(id ?? ""),
    enabled: !!id,
    queryFn: async () => exigir(await cliente.GET("/chat/conversas/{id}", { params: { path: { id: id! } } })),
  });
}

export type AoTransmitir = { aoTexto: (t: string) => void; aoProposta: (p: PropostaTarefa) => void };

type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<Response>;

// Manda a mensagem e lê a resposta em SSE. Falha antes da transmissão ou evento "erro" viram ErroApi.
export async function enviarMensagem(
  deps: { baseUrl: string; sessao: { acesso(): string | null; renovar(): Promise<string> } },
  conversaId: string,
  texto: string,
  cb: AoTransmitir,
  fetchFn: FetchFn = fetchExpo as unknown as FetchFn,
): Promise<void> {
  const fazer = () =>
    fetchFn(`${deps.baseUrl}/chat/conversas/${conversaId}/mensagens`, {
      method: "POST",
      headers: { Authorization: `Bearer ${deps.sessao.acesso() ?? ""}`, "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({ texto }),
    });
  let r = await fazer();
  if (r.status === 401 && (await deps.sessao.renovar()) === "ok") r = await fazer();
  if (!r.ok || !r.body) {
    const corpo = (await r.json().catch(() => ({}))) as { codigo?: string; mensagem?: string };
    throw new ErroApi(r.status, corpo.codigo ?? "desconhecido", corpo.mensagem ?? r.statusText);
  }
  let erro: ErroApi | null = null;
  let terminou = false;
  await lerSSE(r.body as ReadableStream<Uint8Array>, (e) => {
    const d = e.dados as Record<string, unknown>;
    if (e.evento === "texto") cb.aoTexto(String(d.texto ?? ""));
    else if (e.evento === "proposta") cb.aoProposta(d as unknown as PropostaTarefa);
    else if (e.evento === "fim") terminou = true;
    else if (e.evento === "erro") erro = new ErroApi(200, String(d.codigo ?? "interno"), String(d.mensagem ?? ""));
  });
  if (erro) throw erro;
  if (!terminou) throw new ErroApi(200, "interrompido", "A resposta foi interrompida. Tente de novo.");
}

export function useAcoesChat() {
  const deps = useDion();
  const { cliente, queryClient } = deps;
  const atualizarLista = useCallback(() => queryClient.invalidateQueries({ queryKey: CHAVE_CONVERSAS }).catch(() => undefined), [queryClient]);
  return {
    criarConversa: useCallback(async () => {
      const c = exigir(await cliente.POST("/chat/conversas"));
      void atualizarLista();
      return c;
    }, [cliente, atualizarLista]),
    enviar: useCallback(
      async (conversaId: string, texto: string, cb: AoTransmitir) => {
        try {
          await enviarMensagem(deps, conversaId, texto, cb);
        } finally {
          void atualizarLista();
        }
      },
      [deps, atualizarLista],
    ),
    confirmar: useCallback(
      async (id: string) => {
        const p = exigir(await cliente.POST("/chat/propostas/{id}/confirmar", { params: { path: { id } } }));
        // A tarefa nova aparece nas outras telas; a conversa aberta já tem o cartão atualizado localmente.
        void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "chat" }).catch(() => undefined);
        return p;
      },
      [cliente, queryClient],
    ),
    descartar: useCallback(
      async (id: string) => exigir(await cliente.POST("/chat/propostas/{id}/descartar", { params: { path: { id } } })),
      [cliente],
    ),
  };
}

export function useSugerirReflexao() {
  const { cliente } = useDion();
  return useCallback(
    async (tarefaId: string): Promise<Reflexao> =>
      exigir(await cliente.POST("/tarefas/{id}/sugerir-reflexao", { params: { path: { id: tarefaId } } })),
    [cliente],
  );
}
