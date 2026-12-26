import { vi } from "vitest";
import { resposta } from "./montar";

export const tarefaBase = (o: Record<string, unknown> = {}) => ({
  id: "t1", codigo: "ACT-1", setor_id: "s1", pai_id: null, nome: "Pai", descricao: "Texto antigo", prioridade: "media",
  origem_id: null, categoria_ids: [], motivo: "", como: "", porque: "", inicio: null, fim: null,
  inicio_dia: "2026-12-15", fim_dia: "2026-12-31", dia_inteiro: true, datas_fixas: true, janelas: [], recorrencia: null,
  metas: [], progresso_manual: null, lembrete_minutos_antes: 30, lembrete_destino: "app", estado: "aberta",
  periodo_efetivo: { inicio: "2026-12-15T03:00:00Z", fim: "2026-12-31T03:00:00Z" }, progresso: 0, tem_filhos: true,
  criada_em: "2026-12-01T00:00:00Z", alterada_em: "2026-12-01T00:00:00Z", ...o,
});

type Rota = (req: Request) => Response | Promise<Response>;

export function servidorTarefas(rotas: Record<string, Rota> = {}, tarefa = tarefaBase()) {
  const chamadas: { metodo: string; url: string; corpo: string; headers: Headers }[] = [];
  const fetchFn = vi.fn(async (entrada: Request | string) => {
    const req = typeof entrada === "string" ? new Request(entrada) : entrada;
    const url = new URL(req.url);
    const chave = `${req.method} ${url.pathname.replace("/api/v1", "")}`;
    chamadas.push({ metodo: req.method, url: req.url, corpo: req.method === "GET" ? "" : await req.clone().text(), headers: req.headers });
    if (rotas[chave]) return rotas[chave](req);
    if (chave.endsWith("/auth/renovar")) return resposta(200, { acesso: "a", renovacao: "r" });
    if (chave === "GET /setores") return resposta(200, [
      { id: "s1", nome: "Activit", prefixo: "ACT", cor: null, arquivado: false },
      { id: "s2", nome: "Pessoal", prefixo: "PES", cor: null, arquivado: false },
    ]);
    if (chave === "GET /preferencias") return resposta(200, { fuso: "America/Sao_Paulo", resumo_ativo: false, resumo_horario: "08:00", tema: "sistema" });
    if (chave === "GET /categorias") return resposta(200, [{ id: "c1", nome: "Trabalho", cor: null }]);
    if (chave === "GET /origens") return resposta(200, [{ id: "o1", nome: "Chamado" }]);
    if (chave === `GET /tarefas/${tarefa.id}`) return resposta(200, tarefa);
    if (/^GET \/setores\/\w+\/arvore$/.test(chave)) return resposta(200, [{ tarefa, filhos: [] }]);
    if (chave === "GET /hoje") return resposta(200, { data: "2026-12-24", atrasadas: [], do_dia: [] });
    if (chave === "GET /integracoes/google") return resposta(200, { configurada: true, conectada: false, revogada: false });
    if (chave === "GET /em-aberto") return resposta(200, []);
    return resposta(404, { codigo: "nao_encontrado", mensagem: "x" });
  });
  return { fetchFn: fetchFn as unknown as typeof fetch, chamadas };
}
