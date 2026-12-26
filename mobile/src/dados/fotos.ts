import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import { exigir } from "@dion/api";
import { useDion } from "../contexto";

const LADO_MAXIMO = 1024;

export function dimensaoReduzida(largura: number, altura: number): { width: number } | { height: number } | null {
  if (Math.max(largura, altura) <= LADO_MAXIMO) return null;
  return largura >= altura ? { width: LADO_MAXIMO } : { height: LADO_MAXIMO };
}

export function urlFoto(baseUrl: string, setor: { id: string; foto_versao?: string | null }): string | null {
  if (!setor.foto_versao) return null;
  return `${baseUrl}/setores/${setor.id}/foto?v=${encodeURIComponent(setor.foto_versao)}`;
}

export async function escolherFoto(): Promise<string | null> {
  const r = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
  const foto = r.canceled ? null : r.assets?.[0];
  if (!foto) return null;
  const ctx = ImageManipulator.manipulate(foto.uri);
  const tamanho = dimensaoReduzida(foto.width, foto.height);
  if (tamanho) ctx.resize(tamanho);
  const salva = await (await ctx.renderAsync()).saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return salva.uri;
}

export function useAcoesFoto() {
  const { cliente, queryClient } = useDion();
  const atualizar = () => queryClient.invalidateQueries({ queryKey: ["setores"] }).catch(() => undefined);
  return {
    enviar: async (id: string, uri: string) => {
      const corpo = await (await fetch(uri)).blob();
      exigir(
        await cliente.PUT("/setores/{id}/foto", {
          params: { path: { id } },
          body: corpo as unknown as string,
          bodySerializer: (b: unknown) => b as Blob,
          headers: { "Content-Type": "image/jpeg" },
        }),
      );
      await atualizar();
    },
    remover: async (id: string) => {
      exigir(await cliente.DELETE("/setores/{id}/foto", { params: { path: { id } } }));
      await atualizar();
    },
  };
}
