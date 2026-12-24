import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "./gerado";
import type { Sessao } from "./sessao";

export function criarCliente(sessao: Sessao, baseUrl: string, fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)) {
  const copias = new Map<string, { copia: Request; token: string | null }>();

  const middleware: Middleware = {
    onRequest({ request, id }) {
      const acesso = sessao.acesso();
      if (acesso) request.headers.set("Authorization", `Bearer ${acesso}`);
      copias.set(id, { copia: request.clone(), token: acesso });
      return request;
    },
    async onResponse({ response, schemaPath, id }) {
      const guardada = copias.get(id);
      copias.delete(id);
      if (response.status !== 401 || !guardada || schemaPath.startsWith("/auth/")) return undefined;
      const atual = sessao.acesso();
      if (!(atual && atual !== guardada.token)) {
        const resultado = await sessao.renovar();
        if (resultado === "indisponivel") {
          return new Response(
            JSON.stringify({ codigo: "sessao_indisponivel", mensagem: "Servidor indisponível para renovar a sessão." }),
            { status: 503, headers: { "content-type": "application/json" } },
          );
        }
        if (resultado === "expirada") return undefined;
      }
      const repetida = new Request(guardada.copia);
      repetida.headers.set("Authorization", `Bearer ${sessao.acesso()}`);
      return fetchFn(repetida);
    },
    onError({ id }) {
      copias.delete(id);
      return undefined;
    },
  };

  const cliente = createClient<paths>({ baseUrl, fetch: fetchFn });
  cliente.use(middleware);
  return cliente;
}
