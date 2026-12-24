import { ErroApi } from "@dion/api";
import type { BancoOffline } from "./cache";

export type ErroItem = { codigo: string; mensagem: string };

export type ItemFila = {
  id: number;
  tipo: "criar_tarefa" | "marcar_ocorrencia";
  chave: string;
  corpo: unknown;
  alvo?: { tarefaId: string; data: string };
  criadoEm: number;
  erro?: ErroItem;
};

export type ResultadoEnvio = "ok" | "repetir" | { erro: ErroItem };

export type ResumoEsvaziar = { enviados: number; comErro: number; adiados: number };

export function mapearResposta(status: number, corpo: unknown): ResultadoEnvio {
  if (status >= 200 && status < 300) return "ok";
  const c = (corpo ?? {}) as { codigo?: string; mensagem?: string };
  if (status === 409 && c.codigo === "idempotencia_em_andamento") return "repetir";
  if (status >= 500 || status === 408 || status === 425 || status === 429) return "repetir";
  return { erro: { codigo: c.codigo ?? "desconhecido", mensagem: c.mensagem ?? "" } };
}

export function mapearErro(e: unknown): ResultadoEnvio {
  if (e instanceof ErroApi) return mapearResposta(e.status, { codigo: e.codigo, mensagem: e.message });
  return "repetir";
}

export class Fila {
  private ouvintes = new Set<() => void>();
  private emCurso: Promise<ResumoEsvaziar> | null = null;

  constructor(
    private b: BancoOffline,
    private enviar: (item: ItemFila) => Promise<ResultadoEnvio>,
  ) {}

  async adicionar(tipo: ItemFila["tipo"], corpo: unknown, alvo?: ItemFila["alvo"], chave: string = crypto.randomUUID()): Promise<ItemFila> {
    const novo = { tipo, chave, corpo, alvo, criadoEm: Date.now() };
    const id = await this.b.add("fila", novo);
    this.avisar();
    return { ...novo, id };
  }

  async listar(): Promise<ItemFila[]> {
    return (await this.b.getAll("fila")) as ItemFila[];
  }

  async descartar(id: number): Promise<void> {
    await this.b.delete("fila", id);
    this.avisar();
  }

  async limparTudo(): Promise<void> {
    await this.b.clear("fila");
    this.avisar();
  }

  async reenviar(id: number): Promise<void> {
    const item = await this.b.get("fila", id);
    if (!item) return;
    delete item.erro;
    await this.b.put("fila", item);
    this.avisar();
  }

  esvaziar() {
    this.emCurso ??= this.processar().finally(() => {
      this.emCurso = null;
    });
    return this.emCurso;
  }

  aoMudar(fn: () => void): () => void {
    this.ouvintes.add(fn);
    return () => this.ouvintes.delete(fn);
  }

  private avisar() {
    this.ouvintes.forEach((fn) => fn());
  }

  private async processar(): Promise<ResumoEsvaziar> {
    const r = { enviados: 0, comErro: 0, adiados: 0 };
    const tentados = new Set<number>();
    try {
      for (;;) {
        const proximo = (await this.listar()).find((i) => !i.erro && !tentados.has(i.id));
        if (!proximo) break;
        tentados.add(proximo.id);
        let res: ResultadoEnvio;
        try {
          res = await this.enviar(proximo);
        } catch {
          res = "repetir";
        }
        if (res === "ok") {
          await this.b.delete("fila", proximo.id);
          r.enviados++;
        } else if (res === "repetir") {
          r.adiados++;
        } else {
          const atual = await this.b.get("fila", proximo.id);
          if (atual) {
            await this.b.put("fila", { ...atual, erro: res.erro });
            r.comErro++;
          }
        }
      }
    } finally {
      this.avisar();
    }
    return r;
  }
}
