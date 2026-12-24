import { ErroApi } from "./erros";
import type { components } from "./gerado";

export type Esquemas = components["schemas"];

export interface ArmazenamentoSessao {
  lerRenovacao(): Promise<string | null>;
  gravarRenovacao(t: string): Promise<void>;
  limpar(): Promise<void>;
}

export class Sessao {
  private token: string | null = null;
  private emVoo: Promise<boolean> | null = null;
  private ouvintes: Array<() => void> = [];

  constructor(
    private armazenamento: ArmazenamentoSessao,
    private baseUrl: string,
    private fetchFn: typeof fetch = (...a) => globalThis.fetch(...a),
  ) {}

  acesso(): string | null {
    return this.token;
  }

  aoExpirar(fn: () => void): void {
    this.ouvintes.push(fn);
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
      if (renovacao) await this.enviar("/auth/sair", { renovacao });
    } finally {
      await this.armazenamento.limpar();
    }
  }

  renovar(): Promise<boolean> {
    this.emVoo ??= this.renovarAgora().finally(() => {
      this.emVoo = null;
    });
    return this.emVoo;
  }

  private async renovarAgora(): Promise<boolean> {
    const renovacao = await this.armazenamento.lerRenovacao();
    if (renovacao) {
      try {
        const r = await this.enviar("/auth/renovar", { renovacao });
        if (r.ok) {
          await this.guardar((await r.json()) as Esquemas["Sessao"]);
          return true;
        }
        if (r.status >= 500) return false;
      } catch {
        return false;
      }
    }
    this.token = null;
    await this.armazenamento.limpar();
    this.ouvintes.forEach((fn) => fn());
    return false;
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

  private enviar(caminho: string, corpo: unknown): Promise<Response> {
    return this.fetchFn(this.baseUrl.replace(/\/$/, "") + caminho, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(corpo),
    });
  }
}

async function erroDe(r: Response): Promise<Error> {
  const c = (await r.json().catch(() => ({}))) as { codigo?: string; mensagem?: string; detalhes?: unknown };
  return new ErroApi(r.status, c.codigo ?? "desconhecido", c.mensagem ?? r.statusText, c.detalhes);
}
