import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Secao } from "../comum/Secao";
import type { Recomendacao } from "../dados/recomendacoes";
import { RAIO, sombraCartao, useTema } from "../tema";

type Props = { itens: Recomendacao[]; onAbrir: (tarefaId: string) => void; onDispensar: (id: string) => void };

// "Sugestões do dia" da IA: até 3 itens; tocar abre a tarefa ligada, × dispensa. Sem itens, não aparece.
export function CartaoSugestoes({ itens, onAbrir, onDispensar }: Props) {
  const t = useTema();
  if (itens.length === 0) return null;
  return (
    <Secao titulo="✨ Sugestões do dia" contagem={itens.length}>
      <View style={[{ borderRadius: RAIO, backgroundColor: t.fundo, marginTop: 4, marginBottom: 4 }, sombraCartao(t)]}>
        {itens.map((r, i) => (
          <View
            key={r.id}
            testID={`sugestao-${r.id}`}
            style={{ flexDirection: "row", alignItems: "center", borderTopWidth: i === 0 ? 0 : 1, borderTopColor: t.divisoria }}
          >
            <Pressable
              accessibilityRole={r.tarefa_id ? "button" : undefined}
              accessibilityLabel={r.titulo}
              disabled={!r.tarefa_id}
              onPress={() => r.tarefa_id && onAbrir(r.tarefa_id)}
              style={{ flex: 1, paddingVertical: 10, paddingLeft: 12, gap: 2 }}
            >
              <Text style={{ color: t.texto, fontSize: 14, fontWeight: "600" }}>{r.titulo}</Text>
              {!!r.motivo && <Text style={{ color: t.texto2, fontSize: 12 }}>{r.motivo}</Text>}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Dispensar ${r.titulo}`}
              onPress={() => onDispensar(r.id)}
              style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}
            >
              <MaterialCommunityIcons name="close" size={18} color={t.texto2} />
            </Pressable>
          </View>
        ))}
      </View>
    </Secao>
  );
}
