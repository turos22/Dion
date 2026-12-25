import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { criarQueryClient } from "./dados/queryClient";
import { Sessao, criarCliente } from "@dion/api";
import { abrirArmazemIdb, Cache, Fila, RedeNavegador } from "@dion/offline";
import { DionProvider } from "./contexto";
import { criarEnviar } from "./offline/sincronizar";
import { armazenamentoWeb } from "./armazenamentoWeb";
import type { ArmazenamentoSessao } from "@dion/api";
import { carregarChamar, ehDesktop } from "./desktop";
import { criarArmazenamentoDesktop } from "./armazenamentoDesktop";
import { ConfigurarServidor } from "./paginas/ConfigurarServidor";
import { aplicarTemaDoCache } from "./tema/aplicar";
import { App } from "./App";
import "./tema/tokens.css";
import "./tema/estilos.css";

async function iniciar() {
  const raiz = createRoot(document.getElementById("raiz")!);
  let origemApi = import.meta.env.VITE_API_URL ?? "";
  let armazenamento: ArmazenamentoSessao = armazenamentoWeb;
  if (ehDesktop()) {
    const chamar = await carregarChamar();
    origemApi = (await chamar("main.ConfigServico.URLServidor")) as string;
    if (!origemApi) {
      raiz.render(
        <StrictMode>
          <ConfigurarServidor gravar={async (url) => void (await chamar("main.ConfigServico.GravarURLServidor", url))} aoConcluir={() => window.location.reload()} />
        </StrictMode>,
      );
      return;
    }
    armazenamento = criarArmazenamentoDesktop(chamar);
  }
  const baseUrl = `${origemApi}/api/v1`;
  const sessao = new Sessao(armazenamento, baseUrl);
  const cliente = criarCliente(sessao, baseUrl);
  const banco = await abrirArmazemIdb();
  const cache = new Cache(banco);
  await aplicarTemaDoCache(cache);
  const deps = {
    sessao,
    cliente,
    cache,
    fila: new Fila(banco, criarEnviar(cliente), () => crypto.randomUUID()),
    rede: new RedeNavegador(),
    queryClient: criarQueryClient(),
  };
  raiz.render(
    <StrictMode>
      <DionProvider deps={deps}>
        <App />
      </DionProvider>
    </StrictMode>,
  );
}

void iniciar();
