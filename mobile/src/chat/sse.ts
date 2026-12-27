// Leitor de Server-Sent Events sobre um corpo em stream (expo/fetch), sem dependência nova.
export type EventoSSE = { evento: string; dados: unknown };

export class ParserSSE {
  private resto = "";

  alimentar(trecho: string): EventoSSE[] {
    this.resto += trecho.replace(/\r\n/g, "\n");
    const eventos: EventoSSE[] = [];
    let fim: number;
    while ((fim = this.resto.indexOf("\n\n")) >= 0) {
      const bloco = this.resto.slice(0, fim);
      this.resto = this.resto.slice(fim + 2);
      let evento = "message";
      const dados: string[] = [];
      for (const linha of bloco.split("\n")) {
        if (linha.startsWith(":")) continue;
        const [campo, ...v] = linha.split(":");
        const valor = v.join(":").replace(/^ /, "");
        if (campo === "event") evento = valor;
        else if (campo === "data") dados.push(valor);
      }
      if (dados.length === 0) continue;
      const bruto = dados.join("\n");
      let valor: unknown = bruto;
      try {
        valor = JSON.parse(bruto);
      } catch {
        // dado não JSON segue como texto
      }
      eventos.push({ evento, dados: valor });
    }
    return eventos;
  }
}

export async function lerSSE(corpo: ReadableStream<Uint8Array>, aoEvento: (e: EventoSSE) => void): Promise<void> {
  const leitor = corpo.getReader();
  const decodificador = new TextDecoder();
  const parser = new ParserSSE();
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    for (const e of parser.alimentar(decodificador.decode(value, { stream: true }))) aoEvento(e);
  }
  for (const e of parser.alimentar(decodificador.decode() + "\n\n")) aoEvento(e);
}
