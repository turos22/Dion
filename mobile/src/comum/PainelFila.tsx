import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { ItemFila } from "@dion/offline";
import { textoDoCodigo } from "@dion/nucleo";
import { useDion } from "../contexto";
import { RAIO, useTema } from "../tema";

function nomeDoItem(i: ItemFila): string {
  if (i.tipo === "criar_tarefa") {
    const nome = (i.corpo as { nome?: string } | null)?.nome;
    return nome ? `Criar tarefa: ${nome}` : "Criar tarefa";
  }
  if (i.tipo === "marcar_rotina" || i.tipo === "desmarcar_rotina") {
    const nome = (i.corpo as { nome?: string } | null)?.nome ?? "rotina";
    return `${i.tipo === "marcar_rotina" ? "Marcar" : "Desmarcar"} ${nome} em ${i.alvo?.data ?? ""}`.trim();
  }
  return `Marcar ocorrência de ${i.alvo?.data ?? ""}`.trim();
}

function textoDoErro(i: ItemFila): string {
  const e = i.erro!;
  return textoDoCodigo(e.codigo, e.mensagem) ?? (e.mensagem || "Não foi possível enviar. Tente de novo ou descarte.");
}

export function PainelFila() {
  const { fila, sincronizarAgora } = useDion();
  const t = useTema();
  const [itens, setItens] = useState<ItemFila[]>([]);
  const [aberto, setAberto] = useState(false);
  const [falha, setFalha] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    const ler = () => void fila.listar().then((l) => ativo && setItens(l));
    ler();
    const cancelar = fila.aoMudar(ler);
    return () => {
      ativo = false;
      cancelar();
    };
  }, [fila]);

  if (itens.length === 0) return null;
  const comErro = itens.filter((i) => i.erro).length;
  const rotulo = comErro > 0 ? `${comErro} com erro` : `${itens.length} ${itens.length === 1 ? "pendente" : "pendentes"}`;

  return (
    <View style={{ gap: 6, marginBottom: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: aberto }}
        onPress={() => setAberto(!aberto)}
        style={{ alignSelf: "flex-start", borderRadius: RAIO, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: comErro > 0 ? t.fundoAtrasada : t.superficieSuave }}
      >
        <Text style={{ color: comErro > 0 ? t.atrasada : t.texto2, fontWeight: "600", fontSize: 12 }}>{rotulo}</Text>
      </Pressable>
      {falha && (
        <Text accessibilityRole="alert" style={{ color: t.atrasada, fontSize: 12 }}>
          {falha}
        </Text>
      )}
      {aberto &&
        itens.map((i) => (
          <View key={i.id} style={{ borderRadius: RAIO, borderWidth: 1, borderColor: t.divisoria, padding: 10, gap: 4 }}>
            <Text style={{ color: t.texto }}>{nomeDoItem(i)}</Text>
            {i.erro && <Text style={{ color: t.atrasada, fontSize: 12 }}>{textoDoErro(i)}</Text>}
            <View style={{ flexDirection: "row", gap: 16 }}>
              {i.erro && (
                <Pressable accessibilityRole="button" onPress={() => {
                    setFalha(null);
                    fila
                      .reenviar(i.id)
                      .then(sincronizarAgora)
                      .catch(() => setFalha("Não foi possível reenviar. Tente de novo."));
                  }}>
                  <Text style={{ color: t.primaria, fontWeight: "600" }}>Tentar de novo</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={() => void fila.descartar(i.id)}>
                <Text style={{ color: t.texto2, fontWeight: "600" }}>Descartar</Text>
              </Pressable>
            </View>
          </View>
        ))}
    </View>
  );
}
