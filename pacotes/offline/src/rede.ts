export class Rede {
  online(): boolean {
    return navigator.onLine;
  }

  aoMudar(fn: (online: boolean) => void): () => void {
    const on = () => fn(true);
    const off = () => fn(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }
}
