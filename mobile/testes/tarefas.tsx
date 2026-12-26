
import { act, renderRouter } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import { Cache, Fila, type ItemFila } from "@dion/offline";
import { armazemPadrao, gravarUrlServidor } from "../src/config";
import { RedeNativa } from "../src/adaptadores/rede";
import { rotas } from "./rotas";

export const tarefa = (o: Record<string, unknown> = {}) => ({
  id: "t1", codigo: "ACT-1", setor_id: "s1", nome: "Tarefa", descricao: "Texto", prioridade: "media", categoria_ids: [],
  motivo: "", como: "", porque: "", dia_inteiro: true, datas_fixas: false, janelas: [], metas: [], estado: "aberta",
  periodo_efetivo: {}, progresso: 0, tem_filhos: false, criada_em: "2026-12-01T00:00:00Z", alterada_em: "2026-12-01T00:00:00Z", ...o,
});

export const SETORES = [
  { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, arquivado: false, criado_em: "2026-01-01T00:00:00Z" },
  { id: "s2", nome: "Sysop", prefixo: "SYS", cor: null, arquivado: false, criado_em: "2026-01-02T00:00:00Z" },
  { id: "s3", nome: "Antigo", prefixo: "ANT", cor: null, arquivado: true, criado_em: "2026-01-03T00:00:00Z" },
];

export const json = (status: number, corpo?: unknown) =>
  Promise.resolve(new Response(status === 204 ? null : JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } }));

export type Chamada = { metodo: string; url: string; corpo: string; chave: string | null };
type Rota = (c: Chamada) => Promise<Response>;

export function servidor(extras: Record<string, Rota> = {}) {
  const chamadas: Chamada[] = [];
  globalThis.fetch = jest.fn(async (entrada: Request | string, init?: RequestInit) => {
    const req = typeof entrada === "string" ? null : entrada;
    const url = req ? req.url : (entrada as string);
    const metodo = (req ? req.method : init?.method ?? "GET").toUpperCase();
    const caminho = url.replace(/^https?:\/\/[^/]+\/api\/v1/, "").split("?")[0]!;
    const c = { metodo, url, corpo: req && metodo !== "GET" ? await req.clone().text() : "", chave: req?.headers.get("Idempotency-Key") ?? null };
    chamadas.push(c);
    const extra = extras[`${metodo} ${caminho}`];
    if (extra) return extra(c);
    if (caminho === "/auth/renovar") return json(200, { acesso: "a", renovacao: "r1" });
    if (caminho === "/eu") return json(200, { id: "u1", email: "a@b.com" });
    if (caminho === "/setores") return json(200, SETORES);
    if (caminho === "/preferencias") return json(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (caminho === "/categorias" || caminho === "/origens" || caminho === "/em-aberto") return json(200, []);
    if (/^\/setores\/[^/]+\/arvore$/.test(caminho)) return json(200, []);
    if (caminho === "/tarefas/t1") return json(200, tarefa());
    return json(404, { codigo: "nao_encontrado", mensagem: "x" });
  }) as unknown as typeof fetch;
  return chamadas;
}

export const semRede = () => {
  jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
  globalThis.fetch = jest.fn(() => Promise.reject(new TypeError("offline"))) as unknown as typeof fetch;
};

export async function abrir(url: string) {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  const todas = {
    ...rotas(),
    "tarefa/_layout": require("../app/tarefa/_layout"),
    "tarefa/nova": require("../app/tarefa/nova"),
    "tarefa/[id]": require("../app/tarefa/[id]"),
    "setor/[id]": () => null,
  };
  return renderRouter(todas, { initialUrl: url });
}

export async function cacheGravado(chave: string) {
  const cache = new Cache(await armazemPadrao());
  for (let i = 0; i < 50; i++) {
    if (await cache.ler(chave)) return;
    await act(async () => {
      await Promise.resolve();
    });
  }
  throw new Error(`cache ${chave} não gravado`);
}

export async function itensDaFila(): Promise<ItemFila[]> {
  return new Fila(await armazemPadrao(), async () => "ok", () => "x").listar();
}

export async function esperarFila(n: number): Promise<ItemFila[]> {
  for (let i = 0; i < 50; i++) {
    const itens = await itensDaFila();
    if (itens.length === n) return itens;
    await act(async () => {
      await Promise.resolve();
    });
  }
  throw new Error(`fila sem ${n} itens`);
}

