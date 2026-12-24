import { useSyncExternalStore } from "react";
import { useDion } from "../contexto";

export function AvisoOffline() {
  const { rede } = useDion();
  const online = useSyncExternalStore(
    (avisar) => rede.aoMudar(avisar),
    () => rede.online(),
  );
  if (online) return null;
  return (
    <div className="aviso-offline" role="status">
      Sem conexão — mostrando dados salvos. Editar, mover, concluir e excluir ficam indisponíveis.
    </div>
  );
}
