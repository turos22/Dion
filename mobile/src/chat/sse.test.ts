import { ParserSSE, lerSSE } from "./sse";

describe("ParserSSE", () => {
  it("junta trechos partidos no meio de um evento e de um caractere", () => {
    const p = new ParserSSE();
    expect(p.alimentar('event: texto\ndata: {"tex')).toEqual([]);
    expect(p.alimentar('to":"olá"}\n\nevent: fim\r\ndata: {}\r\n\r\n')).toEqual([
      { evento: "texto", dados: { texto: "olá" } },
      { evento: "fim", dados: {} },
    ]);
  });

  it("ignora comentários e blocos sem data", () => {
    const p = new ParserSSE();
    expect(p.alimentar(": ping\n\nevent: x\n\n")).toEqual([]);
  });
});

describe("lerSSE", () => {
  it("lê o corpo em stream até o fim", async () => {
    const enc = new TextEncoder();
    const bytes = enc.encode('event: texto\ndata: {"texto":"a"}\n\nevent: fim\ndata: {}\n\n');
    const corpo = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 7));
        c.enqueue(bytes.slice(7, 30));
        c.enqueue(bytes.slice(30));
        c.close();
      },
    });
    const vistos: string[] = [];
    await lerSSE(corpo, (e) => vistos.push(e.evento));
    expect(vistos).toEqual(["texto", "fim"]);
  });
});
