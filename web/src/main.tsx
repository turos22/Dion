import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { criarQueryClient } from "./dados/queryClient";
import { Sessao, criarCliente } from "@dion/api";
import { abrirBanco, Cache, Fila, Rede } from "@dion/offline";
import { DionProvider } from "./contexto";
import { criarEnviar } from "./offline/sincronizar";
import { armazenamentoWeb } from "./armazenamentoWeb";
import { aplicarTemaDoCache } from "./tema/aplicar";
import { App } from "./App";
import "./tema/tokens.css";
import "./tema/estilos.css";

const baseUrl = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`;

async function iniciar() {
  const sessao = new Sessao(armazenamentoWeb, baseUrl);
  const cliente = criarCliente(sessao, baseUrl);
  const banco = await abrirBanco();
  const cache = new Cache(banco);
  await aplicarTemaDoCache(cache);
  const deps = {
    sessao,
    cliente,
    cache,
    fila: new Fila(banco, criarEnviar(cliente)),
    rede: new Rede(),
    queryClient: criarQueryClient(),
  };
  createRoot(document.getElementById("raiz")!).render(
    <StrictMode>
      <DionProvider deps={deps}>
        <App />
      </DionProvider>
    </StrictMode>,
  );
}

void iniciar();
