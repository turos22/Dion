beforeEach(() => jest.clearAllMocks());

import * as Haptics from "expo-haptics";
import { vibrarLeve, vibrarSucesso } from "./movimento";

it("vibração leve usa impacto Light", () => {
  vibrarLeve();
  expect(Haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Light);
});

it("vibração de sucesso usa notificação Success", () => {
  vibrarSucesso();
  expect(Haptics.notificationAsync).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);
});

it("falha do haptics não estoura", async () => {
  (Haptics.impactAsync as jest.Mock).mockRejectedValueOnce(new Error("sem motor"));
  expect(() => vibrarLeve()).not.toThrow();
  await Promise.resolve();
});
