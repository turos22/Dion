import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { abrirBanco, Cache } from "./cache";

describe("Cache", () => {
  it("CacheIdaVolta", async () => {
    const c = new Cache(await abrirBanco("t-cache"));
    expect(await c.ler("hoje")).toBeNull();
    const antes = Date.now();
    await c.gravar("hoje", { n: 1 });
    const r = await c.ler<{ n: number }>("hoje");
    expect(r?.valor).toEqual({ n: 1 });
    expect(r!.gravadoEm).toBeGreaterThanOrEqual(antes);
    await c.limparTudo();
    expect(await c.ler("hoje")).toBeNull();
  });
});
