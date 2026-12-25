import { DatabaseSync } from "node:sqlite";

type Param = string | number | null;
const bancos = new Map<string, DatabaseSync>();

function lista(params: unknown[]): Param[] {
  return (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as Param[];
}

class BancoTeste {
  constructor(private db: DatabaseSync) {}
  async execAsync(sql: string) {
    this.db.exec(sql);
  }
  async runAsync(sql: string, ...params: unknown[]) {
    const r = this.db.prepare(sql).run(...lista(params));
    return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
  }
  async getAllAsync<T>(sql: string, ...params: unknown[]) {
    return this.db.prepare(sql).all(...lista(params)) as T[];
  }
  async getFirstAsync<T>(sql: string, ...params: unknown[]) {
    return (this.db.prepare(sql).get(...lista(params)) ?? null) as T | null;
  }
}

export async function openDatabaseAsync(nome: string) {
  let db = bancos.get(nome);
  if (!db) {
    db = new DatabaseSync(":memory:");
    bancos.set(nome, db);
  }
  return new BancoTeste(db);
}

export function __limparBancos() {
  for (const db of bancos.values()) db.close();
  bancos.clear();
}
