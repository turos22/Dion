import { renderHook } from "@testing-library/react-native";
import { useCascata } from "./Cascata";

it("anima só os 10 primeiros e só na primeira montagem com conteúdo", async () => {
  const { result, rerender } = await renderHook(({ pronto }: { pronto: boolean }) => useCascata(pronto), { initialProps: { pronto: false } });
  expect(result.current(0)).toBeDefined();
  await rerender({ pronto: true });
  await rerender({ pronto: true });
  expect(result.current(0)).toBeUndefined();
});

it("a partir do 11º item entra sem cascata", async () => {
  const { result } = await renderHook(() => useCascata(false));
  expect(result.current(9)).toBeDefined();
  expect(result.current(10)).toBeUndefined();
});
