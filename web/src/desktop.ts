export type Chamar = (nome: string, ...args: unknown[]) => Promise<unknown>;

// Origem do webview Wails v3: wails://localhost (Linux/macOS) ou http://wails.localhost (Windows).
export function ehDesktop(local: { protocol: string; hostname: string } = window.location): boolean {
  return local.protocol === "wails:" || local.hostname === "wails.localhost";
}

type Runtime = {
  Call: { ByName: (nome: string, ...args: unknown[]) => Promise<unknown> };
  Browser: { OpenURL: (url: string) => Promise<void> };
};

async function carregarRuntime(): Promise<Runtime> {
  const caminho = "/wails/runtime.js";
  return (await import(/* @vite-ignore */ caminho)) as Runtime;
}

export async function carregarChamar(): Promise<Chamar> {
  const rt = await carregarRuntime();
  return (nome, ...args) => rt.Call.ByName(nome, ...args);
}

export async function carregarAbrirExterno(): Promise<(url: string) => Promise<void>> {
  const rt = await carregarRuntime();
  return (url) => rt.Browser.OpenURL(url);
}

export function voltaGoogle(servidor: string): string {
  return `${(servidor || window.location.origin).replace(/\/+$/, "")}/configuracoes`;
}
