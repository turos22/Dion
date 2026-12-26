import { openDB, type DBSchema } from "idb";
import type { Armazem, Loja } from "./armazem";

interface EsquemaDion extends DBSchema {
  cache: { key: string; value: unknown };
  fila: { key: number; value: { id?: number } & Record<string, unknown> };
}

export async function abrirArmazemIdb(nome = "dion"): Promise<Armazem> {
  const db = await openDB<EsquemaDion>(nome, 1, {
    upgrade(d) {
      d.createObjectStore("cache");
      d.createObjectStore("fila", { keyPath: "id", autoIncrement: true });
    },
  });
  return {
    async ler<T>(loja: Loja, chave: string | number) {
      return (await db.get(loja, chave as never)) as T | undefined;
    },
    async gravar(loja, chave, valor) {
      if (loja === "fila") await db.put("fila", valor as EsquemaDion["fila"]["value"]);
      else await db.put("cache", valor, chave as string);
    },
    async apagar(loja, chave) {
      await db.delete(loja, chave as never);
    },
    async listar<T>(loja: Loja) {
      const t = db.transaction(loja);
      const [chaves, valores] = await Promise.all([t.store.getAllKeys(), t.store.getAll()]);
      return chaves.map((chave, i) => ({ chave: chave as string | number, valor: valores[i] as T }));
    },
    async limpar(loja) {
      await db.clear(loja);
    },
    async proximoId() {
      const t = db.transaction("fila", "readwrite");
      const id = await t.store.add({});
      await t.store.delete(id);
      await t.done;
      return id;
    },
  };
}
