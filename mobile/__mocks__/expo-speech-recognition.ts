import { useEffect, useRef } from "react";

// Mock do reconhecimento de voz: os testes emitem eventos e escolhem a resposta da permissão.
type Ouvinte = (e: any) => void;
const ouvintes = new Map<string, Set<Ouvinte>>();
let permitido = true;

export function __emitir(nome: string, evento: unknown = {}) {
  ouvintes.get(nome)?.forEach((f) => f(evento));
}
export function __permitir(valor: boolean) {
  permitido = valor;
}
export function __limpar() {
  permitido = true;
  ouvintes.clear();
  Object.values(ExpoSpeechRecognitionModule).forEach((f) => f.mockClear());
}

export const ExpoSpeechRecognitionModule = {
  requestPermissionsAsync: jest.fn(async () => ({ granted: permitido, canAskAgain: true, expires: "never", status: permitido ? "granted" : "denied" })),
  start: jest.fn(() => __emitir("start")),
  stop: jest.fn(() => __emitir("end")),
  abort: jest.fn(() => __emitir("end")),
};

export function useSpeechRecognitionEvent(nome: string, f: Ouvinte) {
  const atual = useRef(f);
  atual.current = f;
  useEffect(() => {
    const ouvinte: Ouvinte = (e) => atual.current(e);
    if (!ouvintes.has(nome)) ouvintes.set(nome, new Set());
    ouvintes.get(nome)!.add(ouvinte);
    return () => void ouvintes.get(nome)?.delete(ouvinte);
  }, [nome]);
}
