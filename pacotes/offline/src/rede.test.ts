import { afterEach, describe, expect, it, vi } from "vitest";
import { RedeNavegador } from "./rede";

afterEach(() => vi.unstubAllGlobals());

describe("RedeNavegador", () => {
  it("RedeEventosEDesinscrever", () => {
    const ouvintes = new Map<string, () => void>();
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("window", {
      addEventListener: (n: string, f: () => void) => ouvintes.set(n, f),
      removeEventListener: (n: string) => ouvintes.delete(n),
    });
    const r = new RedeNavegador();
    expect(r.online()).toBe(true);
    const fn = vi.fn();
    const sair = r.aoMudar(fn);
    ouvintes.get("offline")!();
    ouvintes.get("online")!();
    expect(fn.mock.calls).toEqual([[false], [true]]);
    sair();
    expect(ouvintes.size).toBe(0);
  });
});
