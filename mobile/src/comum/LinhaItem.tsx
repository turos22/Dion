import { Pressable, Text, View } from "react-native";
import type { Item } from "../dados/emAberto";
import { useTema } from "../tema";
import { BarraProgresso } from "./BarraProgresso";
import { COR_PRIORIDADE, ROTULO_PRIORIDADE } from "@dion/nucleo";
import { Codigo } from "./Codigo";

export function LinhaItem({
  item, cor, meta, atrasada, pendente, offline, onMarcar, onAbrir,
}: {
  item: Item; cor: string; meta: string; atrasada?: boolean; pendente: boolean; offline: boolean; onMarcar: () => void; onAbrir?: () => void;
}) {
  const t = useTema();
  const recorrente = !atrasada && item.ocorrencia != null;
  const feita = recorrente && item.ocorrencia === "feita";
  const bloqueado = pendente || feita || (offline && !recorrente);
  const rotulo = recorrente ? `Marcar como feita: ${item.nome}` : `Concluir ${item.nome}`;
  const borda = atrasada ? t.atrasada : t.primaria;
  return (
    <View testID={`linha-${item.tarefa_id}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: t.divisoria }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rotulo}
        accessibilityHint={offline && !recorrente ? "Indisponível sem conexão" : undefined}
        accessibilityState={{ disabled: bloqueado }}
        disabled={bloqueado}
        onPress={onMarcar}
        hitSlop={12}
        style={{ width: 20, height: 20, borderWidth: 2, borderColor: borda, borderRadius: 5, alignItems: "center", justifyContent: "center", opacity: bloqueado && !feita && !pendente ? 0.5 : 1 }}
      >
        {(feita || pendente) && <Text style={{ color: borda, fontSize: 12, lineHeight: 14 }}>✓</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.nome}`} onPress={onAbrir} disabled={!onAbrir} style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          {item.prioridade !== "media" && (
            <View accessibilityLabel={`Prioridade ${ROTULO_PRIORIDADE[item.prioridade]}`} style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: COR_PRIORIDADE[item.prioridade] }} />
          )}
          <Text style={{ color: t.texto, fontSize: 14, flex: 1 }}>{item.nome}</Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
          <Codigo codigo={item.codigo} cor={cor} />
          {meta !== "" && <Text style={{ color: atrasada ? t.atrasada : t.texto2, fontSize: 11 }}>{meta}</Text>}
          {pendente && <Text style={{ color: t.texto2, fontSize: 11, fontStyle: "italic" }}>pendente de envio</Text>}
        </View>
        {item.progresso > 0 && <BarraProgresso valor={item.progresso} />}
      </Pressable>
    </View>
  );
}
