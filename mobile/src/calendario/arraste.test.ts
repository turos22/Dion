import { deltaDoArraste, ehArrasteHorizontal } from "./arraste";

it("arrastar para a esquerda avança e para a direita volta o mês", () => {
  expect(deltaDoArraste(-80, 5)).toBe(1);
  expect(deltaDoArraste(80, -5)).toBe(-1);
});

it("arraste curto ou vertical não troca o mês", () => {
  expect(deltaDoArraste(-30, 0)).toBe(0);
  expect(deltaDoArraste(-80, 90)).toBe(0);
  expect(ehArrasteHorizontal(5, 40)).toBe(false);
});
