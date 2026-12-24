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
  constructor(private b: BancoOffline) {}

  async gravar(chave: string, valor: unknown): Promise<void> {
    await this.b.put("cache", { valor, gravadoEm: Date.now() }, chave);
  }

  async ler<T>(chave: string): Promise<{ valor: T; gravadoEm: number } | null> {
    const r = await this.b.get("cache", chave);
    return r ? { valor: r.valor as T, gravadoEm: r.gravadoEm } : null;
  }

  async limparTudo(): Promise<void> {
    await this.b.clear("cache");
  }
}
