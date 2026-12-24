import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { lerComCache } from "./leitura";

export type Eu = components["schemas"]["Eu"];

export function useEu() {
  const deps = useDion();
  return useQuery({
    queryKey: ["eu"],
    queryFn: () => lerComCache<Eu>(deps, "eu", async () => exigir(await deps.cliente.GET("/eu"))),
  });
}

export type Cadastro = "categorias" | "origens";

export function useAcoesCadastro(tipo: Cadastro) {
  const { cliente, queryClient } = useDion();
  const atualizar = () => queryClient.invalidateQueries({ queryKey: [tipo] }).catch(() => undefined);
  const categoria = tipo === "categorias";
  return {
    criar: async (nome: string) => {
      exigir(categoria ? await cliente.POST("/categorias", { body: { nome } }) : await cliente.POST("/origens", { body: { nome } }));
      await atualizar();
    },
    renomear: async (id: string, nome: string) => {
      const params = { path: { id } };
      exigir(categoria ? await cliente.PATCH("/categorias/{id}", { params, body: { nome } }) : await cliente.PATCH("/origens/{id}", { params, body: { nome } }));
      await atualizar();
    },
    excluir: async (id: string) => {
      const params = { path: { id } };
      exigir(categoria ? await cliente.DELETE("/categorias/{id}", { params }) : await cliente.DELETE("/origens/{id}", { params }));
      await atualizar();
    },
  };
}
