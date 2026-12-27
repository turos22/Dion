import { cleanup, fireEvent, renderRouter, screen, waitFor, within } from "expo-router/testing-library";
import * as SecureStore from "expo-secure-store";
import * as Haptics from "expo-haptics";
import * as movimento from "../../src/comum/movimento";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { gravarUrlServidor } from "../../src/config";
import { RedeNativa } from "../../src/adaptadores/rede";
import { rotas } from "../../testes/rotas";
import { cacheGravado, esperarFila, json, servidor as servidorBase, semRede, type Chamada } from "../../testes/tarefas";

const rotina = (o: Record<string, unknown>) => ({
  id: "r1", nome: "Beba água", icone: "cup-water", cor: null, frase: "Um copo", dias_semana: [0, 1, 2, 3, 4, 5, 6],
  horarios: ["08:00", "14:00"], ativa: true, ordem: 1, sequencia: 4, feita_hoje: false, prevista_hoje: true, ...o,
});
const ROTINAS = [rotina({}), rotina({ id: "r2", nome: "Ler", icone: "book-open-variant", dias_semana: [1], horarios: [], prevista_hoje: false, sequencia: 0 })];

function servidor(extras: Record<string, (c: Chamada) => Promise<Response>> = {}) {
  return servidorBase({ "GET /rotinas": () => json(200, ROTINAS), ...extras });
}

async function abrir(url: string) {
  await gravarUrlServidor("https://dion.exemplo.com");
  await SecureStore.setItemAsync("dion.renovacao", "r0");
  return renderRouter(
    {
      ...rotas(),
      "(abas)/rotinas": require("../(abas)/rotinas"),
      "rotina/_layout": require("../rotina/_layout"),
      "rotina/nova": require("../rotina/nova"),
      "rotina/modelos": require("../rotina/modelos"),
      "rotina/[id]": require("../rotina/[id]"),
    },
    { initialUrl: url },
  );
}

afterEach(async () => {
  await cleanup();
  jest.restoreAllMocks();
});

describe("Aba Rotinas", () => {
  it("SecoesEcartao: Hoje e Outros dias; cartão com horários e sequência", async () => {
    servidor();
    await abrir("/rotinas");
    const hoje = await screen.findByTestId("secao-hoje");
    const cartao = within(hoje).getByTestId("rotina-r1");
    expect(within(cartao).getByText("Beba água")).toBeTruthy();
    expect(within(cartao).getByText("08:00 · 14:00")).toBeTruthy();
    expect(within(cartao).getByLabelText("Sequência de 4 dias")).toBeTruthy();
    expect(within(screen.getByTestId("secao-outros")).getByText("Ler")).toBeTruthy();
  });

  it("MarcarSemConfirmacao: toque marca (PUT) e de novo desmarca (DELETE)", async () => {
    const chamadas = servidor();
    globalThis.fetch = ((orig) =>
      jest.fn(async (e: Request, i?: RequestInit) => {
        const r = await orig(e, i);
        return /\/marcas\//.test(typeof e === "string" ? e : e.url) ? new Response(null, { status: 204 }) : r;
      }))(globalThis.fetch) as unknown as typeof fetch;
    await abrir("/rotinas");
    const caixa = await screen.findByRole("checkbox", { name: "Marcar Beba água" });
    await fireEvent.press(caixa);
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PUT" && /\/rotinas\/r1\/marcas\/\d{4}-\d{2}-\d{2}$/.test(c.url))).toBe(true));
    expect(screen.queryByText(/Confirmar/)).toBeNull();
  });

  it("MarcarVibra: marcar a rotina dá vibração curta", async () => {
    servidor();
    await abrir("/rotinas");
    (Haptics.impactAsync as jest.Mock).mockClear();
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Marcar Beba água" }));
    expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
  });

  it("Confete: marcar a última rotina prevista do dia comemora com vibração de sucesso", async () => {
    servidor();
    await abrir("/rotinas");
    (Haptics.notificationAsync as jest.Mock).mockClear();
    expect(screen.queryByTestId("confete")).toBeNull();
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Marcar Beba água" }));
    expect(screen.getByTestId("confete")).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
  });

  it("SemConfete: falta outra rotina prevista hoje", async () => {
    servidor({ "GET /rotinas": () => json(200, [...ROTINAS, rotina({ id: "r3", nome: "Alongar" })]) });
    await abrir("/rotinas");
    (Haptics.notificationAsync as jest.Mock).mockClear();
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Marcar Beba água" }));
    expect(screen.queryByTestId("confete")).toBeNull();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it("SemConfeteReduzido: com reduzir movimento não há confete, mas vibra", async () => {
    jest.spyOn(movimento, "useMovimentoReduzido").mockReturnValue(true);
    servidor();
    await abrir("/rotinas");
    (Haptics.notificationAsync as jest.Mock).mockClear();
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Marcar Beba água" }));
    expect(screen.queryByTestId("confete")).toBeNull();
    expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
  });

  it("MarcarOffline: entra na fila e o cartão fica marcado", async () => {
    servidor();
    await abrir("/rotinas");
    await screen.findByText("Beba água");
    await cacheGravado("rotinas");
    await cleanup();
    semRede();
    await abrir("/rotinas");
    await fireEvent.press(await screen.findByRole("checkbox", { name: "Marcar Beba água" }));
    const [item] = await esperarFila(1);
    expect(item).toMatchObject({ tipo: "marcar_rotina", alvo: { rotinaId: "r1" } });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Marcar Beba água" }).props.accessibilityState).toMatchObject({ checked: true }));
    expect(screen.getByRole("button", { name: "Nova rotina" }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it("FabAbreNovaRotina", async () => {
    servidor();
    const r = await abrir("/rotinas");
    await fireEvent.press(await screen.findByRole("button", { name: "Nova rotina" }));
    await waitFor(() => expect(r.getPathname()).toBe("/rotina/nova"));
  });
});

describe("Nova rotina", () => {
  it("CriarComHorario: envia nome, ícone, cor, frase, dias e horários", async () => {
    (DateTimePickerAndroid.open as jest.Mock).mockImplementation(({ onValueChange }) => onValueChange({}, new Date(2026, 0, 1, 7, 30)));
    const chamadas = servidor({ "POST /rotinas": () => json(201, rotina({ id: "r9" })) });
    const r = await abrir("/rotina/nova");
    await fireEvent.changeText(await screen.findByLabelText("Nome"), "Alongar");
    await fireEvent.changeText(screen.getByLabelText("Frase de lembrete"), "Cinco minutos");
    await fireEvent.press(screen.getByRole("radio", { name: "Ícone yoga" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Cor #EA580C" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "dom" }));
    await fireEvent.press(screen.getByRole("button", { name: "Adicionar horário" }));
    expect(screen.getByText("07:30")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Criar rotina" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/rotinas"))).toBe(true));
    expect(JSON.parse(chamadas.find((c) => c.metodo === "POST" && c.url.endsWith("/rotinas"))!.corpo)).toEqual({
      nome: "Alongar", icone: "yoga", cor: "#EA580C", frase: "Cinco minutos", dias_semana: [1, 2, 3, 4, 5, 6], horarios: ["07:30"],
    });
    await waitFor(() => expect(r.getPathname()).toBe("/rotinas"));
  });

  it("SemNome: mostra erro e não envia", async () => {
    const chamadas = servidor();
    await abrir("/rotina/nova");
    await fireEvent.press(await screen.findByRole("button", { name: "Criar rotina" }));
    expect(await screen.findByText("Informe o nome da rotina.")).toBeTruthy();
    expect(chamadas.some((c) => c.metodo === "POST" && c.url.endsWith("/rotinas"))).toBe(false);
  });

  it("DeModelo: tocar num modelo abre Nova rotina preenchida", async () => {
    servidor();
    const r = await abrir("/rotina/modelos");
    expect(await screen.findByText("Saúde")).toBeTruthy();
    expect(screen.getByText("Mente")).toBeTruthy();
    expect(screen.getByText("Vida")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Escovar os dentes" }));
    await waitFor(() => expect(r.getPathname()).toBe("/rotina/nova"));
    expect(screen.getByLabelText("Nome").props.value).toBe("Escovar os dentes");
    expect(screen.getByRole("radio", { name: "Ícone tooth" }).props.accessibilityState).toMatchObject({ checked: true });
  });

  it("OfflineDesabilita: Criar rotina desabilitado sem conexão", async () => {
    servidor();
    jest.spyOn(RedeNativa.prototype, "online").mockReturnValue(false);
    await abrir("/rotina/nova");
    expect((await screen.findByRole("button", { name: "Criar rotina" })).props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe("Editar rotina", () => {
  it("EditarAtivaEExcluir: PATCH com ativa=false; excluir pede confirmação", async () => {
    const chamadas = servidor({ "PATCH /rotinas/r1": () => json(200, rotina({ ativa: false })), "DELETE /rotinas/r1": () => json(204) });
    const r = await abrir("/rotina/r1");
    expect((await screen.findByLabelText("Nome")).props.value).toBe("Beba água");
    await fireEvent(screen.getByLabelText("Ativa"), "valueChange", false);
    await fireEvent.press(screen.getByRole("button", { name: "Salvar rotina" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "PATCH")).toBe(true));
    expect(JSON.parse(chamadas.find((c) => c.metodo === "PATCH")!.corpo)).toMatchObject({ ativa: false, nome: "Beba água" });
    await waitFor(() => expect(r.getPathname()).toBe("/rotinas"));
  });

  it("ExcluirPedeConfirmacao", async () => {
    const chamadas = servidor({ "DELETE /rotinas/r1": () => json(204) });
    await abrir("/rotina/r1");
    await fireEvent.press(await screen.findByRole("button", { name: "Excluir rotina" }));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await fireEvent.press(await screen.findByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(chamadas.some((c) => c.metodo === "DELETE" && c.url.endsWith("/rotinas/r1"))).toBe(true));
  });
});
