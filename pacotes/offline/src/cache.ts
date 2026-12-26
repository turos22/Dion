import type { Armazem } from "./armazem";

export class Cache {
  private geracao = 0;

  constructor(private a: Armazem) {}

  epoca(): number {
    return this.geracao;
  }

  async gravar(chave: string, valor: unknown, epoca?: number): Promise<void> {
    if (epoca !== undefined && epoca !== this.geracao) return;
    await this.a.gravar("cache", chave, { valor, gravadoEm: Date.now() });
  }

  async ler<T>(chave: string): Promise<{ valor: T; gravadoEm: number } | null> {
    const r = await this.a.ler<{ valor: unknown; gravadoEm: number }>("cache", chave);
    return r ? { valor: r.valor as T, gravadoEm: r.gravadoEm } : null;
  }

  async limparTudo(): Promise<void> {
    this.geracao++;
    await this.a.limpar("cache");
  }
}
