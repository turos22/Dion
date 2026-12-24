import { ErroApi } from "./erros";
import type { components } from "./gerado";

export type Esquemas = components["schemas"];

export interface ArmazenamentoSessao {
  lerRenovacao(): Promise<string | null>;
  gravarRenovacao(t: string): Promise<void>;
  limpar(): Promise<void>;
}

export type ResultadoRenovacao = "ok" | "expirada" | "indisponivel";

export class Sessao {
  private token: string | null = null;
  private emVoo: Promise<ResultadoRenovacao> | null = null;
  private ouvintes: Array<() => void> = [];

  constructor(
    private armazenamento: ArmazenamentoSessao,
    private baseUrl: string,
    private fetchFn: typeof fetch = (...a) => globalThis.fetch(...a),
  ) {}

  acesso(): string | null {
    return this.token;
  }

  aoExpirar(fn: () => void): () => void {
    this.ouvintes.push(fn);
    return () => {
      this.ouvintes = this.ouvintes.filter((o) => o !== fn);
    };
  }

  async entrar(email: string, senha: string): Promise<void> {
    await this.criar("/auth/entrar", { email, senha });
  }

  async entrarComGoogle(idToken: string): Promise<void> {
    await this.criar("/auth/google", { id_token: idToken });
  }

  async sair(): Promise<void> {
    const renovacao = await this.armazenamento.lerRenovacao();
    this.token = null;
    try {
      await this.armazenamento.limpar();
    } finally {
      if (renovacao) {
        Promise.resolve()
          .then(() => this.enviar("/auth/sair", { renovacao }, AbortSignal.timeout(5000)))
          .catch(() => undefined);
      }
    }
  }

  renovar(): Promise<ResultadoRenovacao> {
    this.emVoo ??= this.renovarAgora().finally(() => {
      this.emVoo = null;
    });
    return this.emVoo;
  }

  private async renovarAgora(): Promise<ResultadoRenovacao> {
    const renovacao = await this.armazenamento.lerRenovacao();
    if (renovacao) {
      let r: Response;
      try {
        r = await this.enviar("/auth/renovar", { renovacao });
      } catch {
        return "indisponivel";
      }
      if (r.ok) {
        try {
          await this.guardar((await r.json()) as Esquemas["Sessao"]);
        } catch {
          return "indisponivel";
        }
        return "ok";
      }
      if (![400, 401, 403].includes(r.status)) return "indisponivel";
      if ((await this.armazenamento.lerRenovacao()) !== renovacao) return this.token ? "ok" : "expirada";
      await this.armazenamento.limpar();
    } else if (this.token) {
      return "ok";
    }
    this.token = null;
    for (const fn of this.ouvintes) {
      try {
        fn();
      } catch {
        // ouvinte com defeito não impede os demais
      }
    }
    return "expirada";
  }

  private async criar(caminho: string, corpo: unknown): Promise<void> {
    const r = await this.enviar(caminho, corpo);
    if (!r.ok) throw await erroDe(r);
    await this.guardar((await r.json()) as Esquemas["Sessao"]);
  }

  private async guardar(s: Esquemas["Sessao"]): Promise<void> {
    this.token = s.acesso;
    await this.armazenamento.gravarRenovacao(s.renovacao);
  }

  private enviar(caminho: string, corpo: unknown, signal?: AbortSignal): Promise<Response> {
    return this.fetchFn(this.baseUrl.replace(/\/$/, "") + caminho, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
      signal,
    });
  }
}

async function erroDe(r: Response): Promise<Error> {
  const c = (await r.json().catch(() => ({}))) as { codigo?: string; mensagem?: string; detalhes?: unknown };
  return new ErroApi(r.status, c.codigo ?? "desconhecido", c.mensagem ?? r.statusText, c.detalhes);
}
