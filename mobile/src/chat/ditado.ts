import { useEffect, useRef, useState } from "react";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";

export const AVISO_PERMISSAO = "Permita o microfone para ditar.";
const AVISO_FALHA = "Não consegui ouvir. Tente de novo.";

// Ditado pelo reconhecimento nativo do Android, em pt-BR: os resultados parciais entram no campo
// depois do que já estava escrito.
export function useDitado(texto: string, setTexto: (t: string) => void) {
  const [escutando, setEscutando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const base = useRef("");

  useSpeechRecognitionEvent("start", () => setEscutando(true));
  useSpeechRecognitionEvent("end", () => setEscutando(false));
  useSpeechRecognitionEvent("result", (e) => {
    const fala = e.results[0]?.transcript?.trim() ?? "";
    setTexto([base.current, fala].filter(Boolean).join(" "));
  });
  useSpeechRecognitionEvent("error", (e) => {
    setEscutando(false);
    if (e.error === "not-allowed") setAviso(AVISO_PERMISSAO);
    else if (e.error !== "aborted" && e.error !== "no-speech") setAviso(AVISO_FALHA);
  });

  // Sair da tela no meio do ditado não deixa o microfone aberto.
  const ativo = useRef(false);
  ativo.current = escutando;
  useEffect(
    () => () => {
      if (ativo.current) ExpoSpeechRecognitionModule.abort();
    },
    [],
  );

  const alternar = async () => {
    if (escutando) {
      ExpoSpeechRecognitionModule.stop();
      return;
    }
    setAviso(null);
    try {
      const permissao = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permissao.granted) {
        setAviso(AVISO_PERMISSAO);
        return;
      }
      base.current = texto.trim();
      ExpoSpeechRecognitionModule.start({ lang: "pt-BR", interimResults: true, continuous: false });
    } catch {
      setAviso(AVISO_FALHA);
    }
  };

  return { escutando, aviso, alternar };
}
