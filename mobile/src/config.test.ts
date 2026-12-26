import { abrirArmazemSqlite } from "./adaptadores/sqlite";
import { gravarUrlServidor, lerUrlServidor, validarUrlServidor } from "./config";

describe("UrlServidor", () => {
  it("recusa http fora de localhost", () => {
    expect(() => validarUrlServidor("http://exemplo.com")).toThrow();
  });
  it("aceita hosts de desenvolvimento", () => {
    expect(validarUrlServidor("http://10.0.2.2:8080")).toBe("http://10.0.2.2:8080");
    expect(validarUrlServidor("http://localhost:8080")).toBe("http://localhost:8080");
    expect(validarUrlServidor("http://127.0.0.1")).toBe("http://127.0.0.1");
  });
  it("recusa texto que não é URL", () => {
    expect(() => validarUrlServidor("dion")).toThrow();
  });
  it("grava https sem a barra final", async () => {
    const a = await abrirArmazemSqlite("config-1.db");
    expect(await lerUrlServidor(a)).toBe("https://dion.arthuroroscodev.online");
    await gravarUrlServidor("https://dion.exemplo.com/", a);
    expect(await lerUrlServidor(a)).toBe("https://dion.exemplo.com");
  });
});
