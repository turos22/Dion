import { View } from "react-native";

export function rotas() {
  return {
    _layout: require("../app/_layout"),
    index: require("../app/index"),
    servidor: require("../app/servidor"),
    entrar: require("../app/entrar"),
    "(abas)/_layout": require("../app/(abas)/_layout"),
    "(abas)/inicio": () => <View />,
    "(abas)/calendario": () => <View />,
    "(abas)/chat": () => <View />,
    "(abas)/rotinas": () => <View />,
    "(abas)/setores": () => <View />,
    "(abas)/configuracoes": () => <View />,
  };
}
