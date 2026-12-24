import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ItemFila } from "./fila";

interface EsquemaDion extends DBSchema {
  cache: { key: string; value: { valor: unknown; gravadoEm: number } };
  fila: { key: number; value: Omit<ItemFila, "id"> & { id?: number } };
}

export type BancoOffline = IDBPDatabase<EsquemaDion>;

export function abrirBanco(nome = "dion"): Promise<BancoOffline> {
  return openDB<EsquemaDion>(nome, 1, {
    upgrade(db) {
      db.createObjectStore("cache");
      db.createObjectStore("fila", { keyPath: "id", autoIncrement: true });
    },
  });
}

export class Cache {
  private geracao = 0;

  constructor(private b: BancoOffline) {}

  epoca(): number {
    return this.geracao;
  }

  async gravar(chave: string, valor: unknown, epoca?: number): Promise<void> {
    if (epoca !== undefined && epoca !== this.geracao) return;
    await this.b.put("cache", { valor, gravadoEm: Date.now() }, chave);
  }

  async ler<T>(chave: string): Promise<{ valor: T; gravadoEm: number } | null> {
    const r = await this.b.get("cache", chave);
    return r ? { valor: r.valor as T, gravadoEm: r.gravadoEm } : null;
  }

  async limparTudo(): Promise<void> {
    this.geracao++;
    await this.b.clear("cache");
  }
}
