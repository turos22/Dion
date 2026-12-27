// Haptics sem nativo nos testes: só registra as chamadas.
export const ImpactFeedbackStyle = { Light: "light", Medium: "medium", Heavy: "heavy" };
export const NotificationFeedbackType = { Success: "success", Warning: "warning", Error: "error" };
export const impactAsync = jest.fn(async () => undefined);
export const notificationAsync = jest.fn(async () => undefined);
export const selectionAsync = jest.fn(async () => undefined);
