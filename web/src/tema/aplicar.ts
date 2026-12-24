import type { Cache } from "@dion/offline";

export type Tema = "sistema" | "claro" | "escuro";

export function aplicarTema(tema: Tema) {
  document.documentElement.dataset.tema = tema;
}

export async function aplicarTemaDoCache(cache: Cache) {
  try {
    const guardado = await cache.ler<{ tema?: Tema }>("preferencias");
    if (guardado?.valor.tema) aplicarTema(guardado.valor.tema);
  } catch {
    // sem cache legível, fica o tema padrão
  }
}
