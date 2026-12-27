jest.mock("@react-native-community/netinfo", () => require("@react-native-community/netinfo/jest/netinfo-mock.js"));

beforeEach(() => {
  require("expo-sqlite").__limparBancos();
  require("expo-secure-store").__limpar();
  require("expo-notifications").__limpar();
  require("./src/config").__esquecerArmazem?.();
  require("expo-speech-recognition").__limpar();
});

require("./src/queryClient").definirOpcoesQueryClient({ retry: false });

jest.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() } }));

require("react-native-reanimated").setUpTests();

// expo/fetch (corpo em stream, usado no SSE do Chat) delega ao fetch global, que os testes trocam.
jest.mock("expo/fetch", () => ({ fetch: (...a: unknown[]) => (globalThis.fetch as (...x: unknown[]) => Promise<Response>)(...a) }));
