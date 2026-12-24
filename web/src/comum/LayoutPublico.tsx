import type { ReactNode } from "react";

export function LayoutPublico({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <main className="publica">
      <header className="topo">
        <h1>Dion</h1>
        <div className="sub">suas tarefas, por setor</div>
      </header>
      <section className="cartao" aria-labelledby="titulo-publico">
        <h2 id="titulo-publico">{titulo}</h2>
        {children}
      </section>
    </main>
  );
}

export function mensagemDeErro(e: unknown, textos: Record<string, string> = {}): string {
  const codigo = (e as { codigo?: unknown } | null)?.codigo;
  if (typeof codigo === "string" && textos[codigo]) return textos[codigo];
  if (e instanceof TypeError) return "Sem conexão com o servidor. Tente de novo.";
  const msg = (e as { message?: unknown } | null)?.message;
  return typeof msg === "string" && msg && typeof codigo === "string" ? msg : "Algo deu errado. Tente de novo.";
}
