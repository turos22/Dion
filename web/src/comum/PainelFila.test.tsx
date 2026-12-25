import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DionProvider } from "../contexto";
import { Sessao, criarCliente } from "@dion/api";
import { abrirArmazemIdb, Cache, Fila, RedeNavegador, type ItemFila, type ResultadoEnvio } from "@dion/offline";
import { criarQueryClient } from "../dados/queryClient";
import { armazenamentoFalso } from "../testes/montar";
import { PainelFila } from "./PainelFila";

async function montarPainel(enviar: (i: ItemFila) => Promise<ResultadoEnvio> = async () => "repetir") {
  const banco = await abrirArmazemIdb(`painel-${crypto.randomUUID()}`);
  const fila = new Fila(banco, enviar, () => crypto.randomUUID());
  const fetchFn = (async () => new Response(JSON.stringify({ id: "u1", acesso: "a", renovacao: "r" }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const sessao = new Sessao(armazenamentoFalso("r1"), "/api/v1", fetchFn);
  const deps = { sessao, cliente: criarCliente(sessao, "http://teste/api/v1", fetchFn), cache: new Cache(banco), fila, rede: new RedeNavegador(), queryClient: criarQueryClient() };
  render(
    <DionProvider deps={deps}>
      <PainelFila />
    </DionProvider>,
  );
  return { fila };
}

describe("PainelFila", () => {
  it("sem itens não mostra nada", async () => {
    await montarPainel();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("mostra N pendentes", async () => {
    const { fila } = await montarPainel();
    await fila.adicionar("criar_tarefa", { nome: "A" });
    await fila.adicionar("criar_tarefa", { nome: "B" });
    expect(await screen.findByRole("button", { name: /2 pendentes/ })).toBeTruthy();
  });

  it("ErroVisivel: item com setor_arquivado mostra 1 com erro, texto pt-BR e Descartar remove", async () => {
    const { fila } = await montarPainel(async () => ({ erro: { codigo: "setor_arquivado", mensagem: "x" } }));
    await fila.adicionar("criar_tarefa", { nome: "Comprar pão" });
    await fila.esvaziar();
    const botao = await screen.findByRole("button", { name: /1 com erro/ });
    fireEvent.click(botao);
    expect(await screen.findByText("Este setor está arquivado.")).toBeTruthy();
    expect(screen.getByText(/Comprar pão/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    await waitFor(() => expect(screen.queryByText("Este setor está arquivado.")).toBeNull());
    expect(await fila.listar()).toEqual([]);
  });

  it("Tentar de novo limpa o erro e reenvia na hora", async () => {
    let tentativas = 0;
    const { fila } = await montarPainel(async () => (++tentativas === 1 ? { erro: { codigo: "setor_arquivado", mensagem: "x" } } : "ok"));
    await fila.adicionar("criar_tarefa", { nome: "A" });
    await fila.esvaziar();
    fireEvent.click(await screen.findByRole("button", { name: /1 com erro/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }));
    await waitFor(async () => expect(await fila.listar()).toEqual([]));
    expect(tentativas).toBe(2);
  });
});
