import { Text } from "react-native";
import { useTema } from "../tema";

export function Ok({ texto }: { texto: string }) {
  const t = useTema();
  return <Text style={{ color: t.primaria }}>{texto}</Text>;
}
