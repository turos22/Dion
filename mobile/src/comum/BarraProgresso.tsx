import { View } from "react-native";
import { useTema } from "../tema";

export function BarraProgresso({ valor }: { valor: number }) {
  const t = useTema();
  const v = Math.max(0, Math.min(100, Math.round(valor)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: v }}
      style={{ height: 4, borderRadius: 2, backgroundColor: t.divisoria, marginTop: 6 }}
    >
      <View style={{ width: `${v}%`, height: "100%", borderRadius: 2, backgroundColor: t.primaria }} />
    </View>
  );
}
