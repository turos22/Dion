export type Chamar = (nome: string, ...args: unknown[]) => Promise<unknown>;

// Origem do webview Wails v3: wails://localhost (Linux/macOS) ou http://wails.localhost (Windows).
export function ehDesktop(local: { protocol: string; hostname: string } = window.location): boolean {
  return local.protocol === "wails:" || local.hostname === "wails.localhost";
}

type Runtime = { Call: { ByName: (nome: string, ...args: unknown[]) => Promise<unknown> } };

export async function carregarChamar(): Promise<Chamar> {
  const caminho = "/wails/runtime.js";
  const rt = (await import(/* @vite-ignore */ caminho)) as Runtime;
  return (nome, ...args) => rt.Call.ByName(nome, ...args);
}
