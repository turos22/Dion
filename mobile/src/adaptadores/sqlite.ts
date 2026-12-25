import { openDatabaseAsync } from "expo-sqlite";
import type { Armazem, Loja } from "@dion/offline";

export type ArmazemSqlite = Armazem & {
  lerConfig<T>(chave: string): Promise<T | undefined>;
  gravarConfig(chave: string, valor: unknown): Promise<void>;
};

type Linha = { chave: string | number; valor: string };

const COLUNA: Record<Loja, string> = { cache: "chave", fila: "id" };

export async function abrirArmazemSqlite(nome = "dion.db"): Promise<ArmazemSqlite> {
  const db = await openDatabaseAsync(nome);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS cache (chave TEXT PRIMARY KEY, valor TEXT);
    CREATE TABLE IF NOT EXISTS fila (id INTEGER PRIMARY KEY AUTOINCREMENT, valor TEXT);
    CREATE TABLE IF NOT EXISTS config (chave TEXT PRIMARY KEY, valor TEXT);
  `);
  const ler = async <T>(tabela: string, coluna: string, chave: string | number) => {
    const l = await db.getFirstAsync<{ valor: string }>(`SELECT valor FROM ${tabela} WHERE ${coluna} = ?`, chave);
    return l ? (JSON.parse(l.valor) as T) : undefined;
  };
  return {
    ler: (loja, chave) => ler(loja, COLUNA[loja], chave),
    async gravar(loja, chave, valor) {
      const k = loja === "fila" ? (valor as { id: number }).id : chave;
      await db.runAsync(`INSERT OR REPLACE INTO ${loja} (${COLUNA[loja]}, valor) VALUES (?, ?)`, k, JSON.stringify(valor));
    },
    async apagar(loja, chave) {
      await db.runAsync(`DELETE FROM ${loja} WHERE ${COLUNA[loja]} = ?`, chave);
    },
    async listar<T>(loja: Loja) {
      const linhas = await db.getAllAsync<Linha>(`SELECT ${COLUNA[loja]} AS chave, valor FROM ${loja} ORDER BY ${COLUNA[loja]}`);
      return linhas.map((l) => ({ chave: l.chave, valor: JSON.parse(l.valor) as T }));
    },
    async limpar(loja) {
      await db.runAsync(`DELETE FROM ${loja}`);
    },
    async proximoId() {
      const r = await db.runAsync("INSERT INTO fila (valor) VALUES ('{}')");
      await db.runAsync("DELETE FROM fila WHERE id = ?", r.lastInsertRowId);
      return r.lastInsertRowId;
    },
    lerConfig: (chave) => ler("config", "chave", chave),
    async gravarConfig(chave, valor) {
      await db.runAsync("INSERT OR REPLACE INTO config (chave, valor) VALUES (?, ?)", chave, JSON.stringify(valor));
    },
  };
}
