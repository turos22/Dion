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
  const { parar } = iniciarNotificacoes({ cache, queryClient }, { agendar, agora: () => new Date("2026-12-24T12:00:00Z") });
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

async function prepararCache(nome: string) {
  const cache = new Cache(await abrirArmazemSqlite(nome));
  await cache.gravar("preferencias", { fuso: "America/Sao_Paulo", resumo_ativo: true, resumo_horario: "07:00", tema: "sistema" });
  return cache;
}

test("emCurso espera o replanejamento em voo e parar impede novo agendamento", async () => {
  const cache = await prepararCache("r2.db");
  const queryClient = new QueryClient();
  let liberar!: () => void;
  const agendar = jest.fn(() => new Promise<{ permitido: boolean }>((r) => (liberar = () => r({ permitido: true }))));
  const n = iniciarNotificacoes({ cache, queryClient }, { agendar, agora: () => new Date("2026-12-24T12:00:00Z") });
  await esperar();
  await esperar();
  expect(agendar).toHaveBeenCalledTimes(1);
  n.parar();
  let terminou = false;
  void n.emCurso().then(() => (terminou = true));
  await esperar();
  expect(terminou).toBe(false);
  liberar();
  await n.emCurso();
  expect(terminou).toBe(true);
  expect(agendar).toHaveBeenCalledTimes(1);
  queryClient.clear();
});

test("não agenda se o cache foi limpo (época mudou) durante a coleta", async () => {
  const cache = await prepararCache("r3.db");
  const queryClient = new QueryClient();
  const agendar = jest.fn(async () => ({ permitido: true }));
  const original = cache.ler.bind(cache);
  jest.spyOn(cache, "ler").mockImplementation(async (chave: string) => {
    const v = await original(chave);
    await cache.limparTudo();
    return v;
  });
  const n = iniciarNotificacoes({ cache, queryClient }, { agendar, agora: () => new Date("2026-12-24T12:00:00Z") });
  await n.emCurso();
  expect(agendar).not.toHaveBeenCalled();
  n.parar();
  queryClient.clear();
});
