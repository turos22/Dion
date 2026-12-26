import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { RAIO, useTema } from "../tema";

export function Campo({ rotulo, ...props }: { rotulo: string } & TextInputProps) {
  const t = useTema();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: t.texto2, fontSize: 13 }}>{rotulo}</Text>
      <TextInput
        accessibilityLabel={rotulo}
        placeholderTextColor={t.texto2}
        style={[estilos.entrada, { color: t.texto, borderColor: t.divisoria, backgroundColor: t.fundo }]}
        {...props}
      />
    </View>
  );
}

const estilos = StyleSheet.create({
  entrada: { borderWidth: 1, borderRadius: RAIO, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
});
