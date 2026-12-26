import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import type { FonteRede } from "@dion/offline";

const estaOnline = (s: Pick<NetInfoState, "isConnected" | "isInternetReachable">) => !!s.isConnected && s.isInternetReachable !== false;

export class RedeNativa implements FonteRede {
  private atual = true;

  constructor() {
    NetInfo.addEventListener((s) => {
      this.atual = estaOnline(s);
    });
  }

  online(): boolean {
    return this.atual;
  }

  aoMudar(fn: (online: boolean) => void): () => void {
    return NetInfo.addEventListener((s) => fn(estaOnline(s)));
  }
}
