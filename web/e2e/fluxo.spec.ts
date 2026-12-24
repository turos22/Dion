import { expect, test, type Page } from "@playwright/test";

const EMAIL = process.env.DION_E2E_EMAIL ?? "e2e@dion.test";
const SENHA = process.env.DION_E2E_SENHA ?? "";
const COR_ACT = "rgb(31, 79, 224)";

const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const ano = hoje.slice(0, 4);
const dez = (d: number) => `${ano}-12-${String(d).padStart(2, "0")}`;

const menu = (page: Page, nome: string) => page.getByRole("navigation", { name: "Barra lateral" }).getByRole("link", { name: nome });
const campo = (page: Page, nome: string) => page.getByLabel(nome, { exact: true });

async function salvarDatas(page: Page, inicio: string, fim: string) {
  await campo(page, "Início").fill(inicio);
  await campo(page, "Fim").fill(fim);
  await page.getByRole("button", { name: "Salvar" }).click();
}

async function novaTarefa(page: Page, nome: string, data: string, detalhes: boolean) {
  await expect(page.getByRole("heading", { name: "Nova tarefa", level: 1 })).toBeVisible();
  await campo(page, "Nome").fill(nome);
  if (data) await campo(page, "Data").fill(data);
  await page.getByRole("button", { name: detalhes ? "Criar e ver mais detalhes" : "Criar", exact: true }).click();
}

test("fluxo completo do Dion no navegador", async ({ page, context }) => {
  test.setTimeout(90_000);

  await page.goto("/");
  await expect(page).toHaveURL(/\/entrar$/);
  await campo(page, "E-mail").fill(EMAIL);
  await campo(page, "Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Hoje", level: 1 })).toBeVisible();
  await expect(page.locator(".secao", { hasText: "Para hoje" }).locator(".n")).toHaveText("0");
  await expect(page.locator(".lista .linha")).toHaveCount(0);

  await menu(page, "Setores").click();
  await page.getByRole("button", { name: "Novo setor" }).click();
  await campo(page, "Nome").fill("ACT");
  await campo(page, "Prefixo").fill("ACT");
  await page.getByRole("button", { name: "Criar setor" }).click();
  await expect(page.locator(".setor .tag", { hasText: "ACT" })).toBeVisible();

  await menu(page, "Início").click();
  await page.getByRole("link", { name: "Nova tarefa" }).click();
  await novaTarefa(page, "Pai", dez(1), true);
  await expect(page.getByRole("heading", { name: "Pai", level: 1 })).toBeVisible();
  const urlPai = page.url();
  await salvarDatas(page, dez(1), dez(31));
  await expect(campo(page, "Fim")).toHaveValue(dez(31));

  await page.getByRole("link", { name: "+ subtarefa" }).click();
  await novaTarefa(page, "Filho", dez(20), true);
  await expect(page.getByRole("heading", { name: "Filho", level: 1 })).toBeVisible();
  const urlFilho = page.url();
  await salvarDatas(page, dez(20), dez(25));
  await expect(campo(page, "Fim")).toHaveValue(dez(25));

  await page.getByRole("link", { name: "Tarefa pai" }).click();
  await expect(page).toHaveURL(urlPai);
  const modoDatas = page.getByRole("combobox", { name: "Datas fixas" });
  await expect(modoDatas).toHaveValue("calculadas");
  await modoDatas.selectOption("fixas");
  await salvarDatas(page, dez(1), dez(31));
  await expect(modoDatas).toHaveValue("fixas");
  await expect(campo(page, "Fim")).toHaveValue(dez(31));
  await salvarDatas(page, dez(1), dez(15));
  const confirmacao = page.getByRole("alertdialog", { name: "Ajustar o período das subtarefas?" });
  await expect(confirmacao).toBeVisible();
  await expect(confirmacao.getByRole("listitem")).toContainText(["Filho"]);
  await confirmacao.getByRole("button", { name: "Confirmar" }).click();
  await expect(confirmacao).toBeHidden();
  await expect(campo(page, "Fim")).toHaveValue(dez(15));

  await page.goto(urlFilho);
  await expect(page.getByRole("heading", { name: "Filho", level: 1 })).toBeVisible();
  await expect(campo(page, "Fim")).toHaveValue(dez(15));

  await menu(page, "Início").click();
  await page.getByRole("link", { name: "Nova tarefa" }).click();
  await novaTarefa(page, "Tarefa de hoje", hoje, false);
  await expect(page.getByRole("heading", { name: "Hoje", level: 1 })).toBeVisible();
  const paraHoje = page.locator(".secao", { hasText: "Para hoje" }).locator("+ ul.lista");
  const linhaHoje = paraHoje.locator(".linha", { hasText: "Tarefa de hoje" });
  await expect(linhaHoje).toBeVisible();
  await expect(linhaHoje).toContainText(/ACT-\d+/);

  await context.setOffline(true);
  await page.getByRole("link", { name: "Nova tarefa" }).click();
  await expect(page.getByText("Sem conexão: a tarefa fica pendente")).toBeVisible();
  await novaTarefa(page, "Tarefa offline", "", false);
  const painel = page.locator(".painel-fila-botao");
  await expect(painel).toHaveText("1 pendente");
  await context.setOffline(false);
  await expect(painel).toBeHidden();
  await page.getByRole("button", { name: /^Em aberto/ }).click();
  await expect(page.locator(".lista .linha", { hasText: "Tarefa offline" })).toContainText(/ACT-\d+/);

  await menu(page, "Calendário").click();
  const diaHoje = page.locator(".mes .d.hoje");
  await expect(diaHoje).toBeVisible();
  await expect(diaHoje.getByTestId("ponto")).toHaveCSS("background-color", COR_ACT);
});
