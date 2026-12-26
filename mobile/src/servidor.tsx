import { createContext, useContext } from "react";

export type ValorServidor = { url: string | null; definir: (url: string) => void };

export const ContextoServidor = createContext<ValorServidor>({ url: null, definir: () => undefined });

export const useServidor = () => useContext(ContextoServidor);
