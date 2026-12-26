import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { exigir, type components } from "@dion/api";
import { useDion } from "../contexto";
import { aplicarTema } from "../tema";
import { CHAVES_TAREFAS } from "./chaves";
import { lerComCache, useRefazerAoMudarRede } from "./leitura";

export type Preferencias = components["schemas"]["Preferencias"];

export function usePreferencias() {
  const deps = useDion();
  useRefazerAoMudarRede("preferencias");
  return useQuery({
    queryKey: ["preferencias"],
    queryFn: () => lerComCache<Preferencias>(deps, "preferencias", async () => exigir(await deps.cliente.GET("/preferencias"))),
  });
}

export function useSalvarPreferencias() {
  const { cliente, queryClient } = useDion();
  return async (novas: Preferencias, fusoMudou: boolean) => {
    const salvas = exigir(await cliente.PUT("/preferencias", { body: novas }));
    queryClient.setQueryData(["preferencias"], { dados: salvas, desatualizado: false });
    if (fusoMudou) {
      await Promise.all([...CHAVES_TAREFAS, "preferencias"].map((k) => queryClient.invalidateQueries({ queryKey: [k] }))).catch(() => undefined);
    }
    return salvas;
  };
}

export function useAplicarTema() {
  const tema = usePreferencias().data?.dados.tema;
  useEffect(() => {
    if (tema) aplicarTema(tema);
  }, [tema]);
}

export function useEu() {
  const { cliente } = useDion();
  return useQuery({ queryKey: ["eu"], queryFn: async () => exigir(await cliente.GET("/eu")) });
}
