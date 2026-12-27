jest.mock("@react-native-community/netinfo", () => require("@react-native-community/netinfo/jest/netinfo-mock.js"));

beforeEach(() => {
  require("expo-sqlite").__limparBancos();
  require("expo-secure-store").__limpar();
  require("expo-notifications").__limpar();
  require("./src/config").__esquecerArmazem?.();
});

require("./src/queryClient").definirOpcoesQueryClient({ retry: false });

jest.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: { open: jest.fn(), dismiss: jest.fn() } }));

require("react-native-reanimated").setUpTests();
