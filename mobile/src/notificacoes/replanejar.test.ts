import { QueryClient } from "@tanstack/react-query";
import { Cache } from "@dion/offline";
import { abrirArmazemSqlite } from "../adaptadores/sqlite";
import { iniciarNotificacoes } from "./replanejar";

const esperar = () => new Promise((r) => setTimeout(r, 0));

test("replaneja ao iniciar e quando hoje, mes ou preferencias chegam; ignora outras chaves", async () => {
  const cache = new Cache(await abrirArmazemSqlite("r1.db"));
  await cache.gravar("preferencias", { fuso: "America/Sao_Paulo", resumo_ativo: true, resumo_horario: "07:00", tema: "sistema" });
  const queryClient = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const agendar = jest.fn(async () => ({ permitido: true }));
  const parar = iniciarNotificacoes({ cache, queryClient }, { agendar, agora: () => new Date("2026-12-24T12:00:00Z") });
  await esperar();
  await esperar();
  expect(agendar).toHaveBeenCalledTimes(1);
  expect((agendar.mock.calls[0] as unknown[])[0]).toHaveLength(7);

  queryClient.setQueryData(["setores"], []);
  await esperar();
  expect(agendar).toHaveBeenCalledTimes(1);

  queryClient.setQueryData(["mes", 2026, 12], { dados: [], desatualizado: false });
  await esperar();
  await esperar();
  expect(agendar).toHaveBeenCalledTimes(2);

  parar();
  queryClient.setQueryData(["hoje"], { dados: {}, desatualizado: false });
  await esperar();
  await esperar();
  expect(agendar).toHaveBeenCalledTimes(2);
  queryClient.clear();
});
