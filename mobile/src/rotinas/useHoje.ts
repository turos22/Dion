import { hojeNoFuso } from "@dion/nucleo";
import { usePreferencias } from "../dados/preferencias";

export function useHojeDoUsuario(): string {
  const fuso = usePreferencias().data?.dados.fuso ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  return hojeNoFuso(fuso);
}
