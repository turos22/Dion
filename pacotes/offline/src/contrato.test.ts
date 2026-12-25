import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import type { Armazem, Loja } from "./armazem";
import { abrirArmazemIdb } from "./idb";
import { testarArmazem } from "./contrato";

class ArmazemEmMemoria implements Armazem {
  private lojas: Record<Loja, Map<string | number, unknown>> = { cache: new Map(), fila: new Map() };
  private contador = 0;

  async ler<T>(loja: Loja, chave: string | number) {
    return this.lojas[loja].get(chave) as T | undefined;
  }
  async gravar(loja: Loja, chave: string | number, valor: unknown) {
    this.lojas[loja].set(chave, valor);
  }
  async apagar(loja: Loja, chave: string | number) {
    this.lojas[loja].delete(chave);
  }
  async listar<T>(loja: Loja) {
    const itens = [...this.lojas[loja]].map(([chave, valor]) => ({ chave, valor: valor as T }));
    return loja === "fila" ? itens.sort((a, b) => Number(a.chave) - Number(b.chave)) : itens;
  }
  async limpar(loja: Loja) {
    this.lojas[loja].clear();
  }
  async proximoId() {
    return ++this.contador;
  }
}

testarArmazem("idb", () => abrirArmazemIdb(`t-${crypto.randomUUID()}`));
testarArmazem("memoria", async () => new ArmazemEmMemoria());

describe("idb: ids sobrevivem à reabertura", () => {
  it("IdbIdsMonotonicosAposReabrir", async () => {
    const nome = `t-${crypto.randomUUID()}`;
    const a = await abrirArmazemIdb(nome);
    const id1 = await a.proximoId("fila");
    await a.gravar("fila", id1, { id: id1 });
    const b = await abrirArmazemIdb(nome);
    expect(await b.proximoId("fila")).toBeGreaterThan(id1);
    expect((await b.listar("fila")).map((x) => x.chave)).toEqual([id1]);
  });
});
