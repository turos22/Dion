import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "./gerado";
import type { Sessao } from "./sessao";

export function criarCliente(sessao: Sessao, baseUrl: string, fetchFn: typeof fetch = (...a) => globalThis.fetch(...a)) {
  const copias = new Map<string, Request>();

  const middleware: Middleware = {
    onRequest({ request, id }) {
      const acesso = sessao.acesso();
      if (acesso) request.headers.set("Authorization", `Bearer ${acesso}`);
      copias.set(id, request.clone());
      return request;
    },
    async onResponse({ response, schemaPath, id }) {
      const copia = copias.get(id);
      copias.delete(id);
      if (response.status !== 401 || !copia || schemaPath.startsWith("/auth/")) return undefined;
      if (!(await sessao.renovar())) return undefined;
      const repetida = new Request(copia);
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
