import { Pressable, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { Item } from "../dados/emAberto";
import { RAIO, sombraCartao, useTema } from "../tema";
import { BarraProgresso } from "./BarraProgresso";
import { CheckAnimado } from "./CheckAnimado";
import Animated from "react-native-reanimated";
import { saidaEncolhe, transicaoLista, vibrarLeve } from "./movimento";
import { COR_PRIORIDADE, ROTULO_PRIORIDADE } from "@dion/nucleo";

// Tarefa em cartão: barra lateral na cor da Área, círculo de concluir, nome,
// contador de subtarefas e bandeira para prioridade alta/urgente. Sem código.
export function LinhaItem({
  item, cor, meta, atrasada, pendente, offline, onMarcar, onAbrir, subtarefas, concluindo = false,
}: {
  item: Item; cor: string; meta: string; atrasada?: boolean; pendente: boolean; offline: boolean; onMarcar: () => void; onAbrir?: () => void;
  subtarefas?: { feitas: number; total: number };
  // Conclusão confirmada: mostra o ✓ enquanto a linha espera para sair.
  concluindo?: boolean;
}) {
  const t = useTema();
  const recorrente = !atrasada && item.ocorrencia != null;
  const feita = recorrente && item.ocorrencia === "feita";
  const bloqueado = pendente || feita || concluindo || (offline && !recorrente);
  const rotulo = recorrente ? `Marcar como feita: ${item.nome}` : `Concluir ${item.nome}`;
  const borda = atrasada ? t.atrasada : t.primaria;
  const bandeira = item.prioridade === "alta" || item.prioridade === "urgente";
  return (
    <Animated.View
      testID={`linha-${item.tarefa_id}`}
      exiting={saidaEncolhe}
      layout={transicaoLista}
      style={[{ flexDirection: "row", backgroundColor: t.fundo, borderRadius: RAIO, marginVertical: 4, overflow: "hidden" }, sombraCartao(t)]}
    >
      <View testID={`faixa-${item.tarefa_id}`} style={{ width: 5, backgroundColor: cor }} />
      <View style={{ flex: 1, flexDirection: "row", alignItems: "center", paddingVertical: 6, paddingRight: 12 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={rotulo}
          accessibilityHint={offline && !recorrente ? "Indisponível sem conexão" : undefined}
          accessibilityState={{ disabled: bloqueado }}
          disabled={bloqueado}
          onPress={() => {
            vibrarLeve();
            onMarcar();
          }}
          style={{ width: 48, minHeight: 48, alignItems: "center", justifyContent: "center", opacity: bloqueado && !feita && !pendente && !concluindo ? 0.5 : 1 }}
        >
          <CheckAnimado marcado={feita || pendente || concluindo} cor={borda} corCheck={t.sobrePrimaria} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.nome}`} onPress={onAbrir} disabled={!onAbrir} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
          <Text style={{ color: t.texto, fontSize: 15 }}>{item.nome}</Text>
          {(meta !== "" || pendente || (subtarefas && subtarefas.total > 0)) && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
              {subtarefas && subtarefas.total > 0 && (
                <Text accessibilityLabel={`${subtarefas.feitas} de ${subtarefas.total} subtarefas`} style={{ color: t.texto2, fontSize: 12 }}>
                  {`⊑ ${subtarefas.feitas}/${subtarefas.total}`}
                </Text>
              )}
              {meta !== "" && <Text style={{ color: atrasada ? t.atrasada : t.texto2, fontSize: 12 }}>{meta}</Text>}
              {pendente && <Text style={{ color: t.texto2, fontSize: 12, fontStyle: "italic" }}>pendente de envio</Text>}
            </View>
          )}
          {item.progresso > 0 && <BarraProgresso valor={item.progresso} />}
        </Pressable>
        {bandeira && (
          <View accessibilityLabel={`Prioridade ${ROTULO_PRIORIDADE[item.prioridade]}`} style={{ paddingLeft: 8 }}>
            <MaterialCommunityIcons name="flag" size={18} color={COR_PRIORIDADE[item.prioridade]} />
          </View>
        )}
      </View>
    </Animated.View>
  );
}
