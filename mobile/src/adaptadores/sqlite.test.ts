import { testarArmazem } from "@dion/offline/contrato";
import { abrirArmazemSqlite } from "./sqlite";

let n = 0;
testarArmazem("sqlite", () => abrirArmazemSqlite(`teste-${n++}.db`));

describe("ArmazemSqlite", () => {
  it("FilaUsaIdDoValorComoChave", async () => {
    const a = await abrirArmazemSqlite(`teste-${n++}.db`);
    const id = await a.proximoId("fila");
    await a.gravar("fila", id, { id, x: 1 });
    expect(await a.ler("fila", id)).toEqual({ id, x: 1 });
    expect(await a.listar("fila")).toEqual([{ chave: id, valor: { id, x: 1 } }]);
  });

  it("ConfigPersisteEntreAberturas", async () => {
    const nome = `teste-${n++}.db`;
    await (await abrirArmazemSqlite(nome)).gravarConfig("k", { v: 1 });
    expect(await (await abrirArmazemSqlite(nome)).lerConfig("k")).toEqual({ v: 1 });
  });
});
