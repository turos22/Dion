import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { criarQueryClient } from "./dados/queryClient";
import { Sessao, criarCliente } from "@dion/api";
import { abrirBanco, Cache, Fila, Rede, mapearErro, mapearResposta, type ItemFila } from "@dion/offline";
import { DionProvider, type Cliente } from "./contexto";
import { armazenamentoWeb } from "./armazenamentoWeb";
import { aplicarTemaDoCache } from "./tema/aplicar";
import { App } from "./App";
import "./tema/tokens.css";
import "./tema/estilos.css";

const baseUrl = `${import.meta.env.VITE_API_URL ?? ""}/api/v1`;

function enviarItem(cliente: Cliente) {
  return async (item: ItemFila) => {
    try {
      const header = { "Idempotency-Key": item.chave };
      const r =
        item.tipo === "criar_tarefa"
          ? await cliente.POST("/tarefas", { params: { header }, body: item.corpo as never })
          : await cliente.PUT("/tarefas/{id}/ocorrencias/{data}", {
              params: { header, path: { id: item.alvo!.tarefaId, data: item.alvo!.data } },
              body: item.corpo as never,
            });
      return mapearResposta(r.response.status, r.error);
    } catch (e) {
      return mapearErro(e);
    }
  };
}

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
    fila: new Fila(banco, enviarItem(cliente)),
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
