import { useState } from "react";
import { Text, View } from "react-native";
import { Button } from "react-native-paper";
import { mensagemErroIA, useAcoesChat, type PropostaTarefa } from "../dados/chat";
import { RAIO, sombraCartao, useTema } from "../tema";

function quando(p: PropostaTarefa): string | null {
  if (!p.data) return null;
  const [a, m, d] = p.data.split("-");
  return `${d}/${m}/${a}${p.hora ? ` às ${p.hora}` : ""}`;
}

// Cartão da tarefa sugerida pela IA: só vira tarefa ao tocar em Criar.
export function CartaoProposta({ proposta, aoMudar }: { proposta: PropostaTarefa; aoMudar: (p: PropostaTarefa) => void }) {
  const t = useTema();
  const { confirmar, descartar } = useAcoesChat();
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const agir = async (f: (id: string) => Promise<PropostaTarefa>) => {
    setOcupado(true);
    setErro(null);
    try {
      aoMudar(await f(proposta.id));
    } catch (e) {
      setErro(mensagemErroIA(e));
    } finally {
      setOcupado(false);
    }
  };
  const detalhes = [proposta.area_nome, quando(proposta), proposta.prioridade].filter(Boolean).join(" · ");
  return (
    <View testID={`proposta-${proposta.id}`} style={{ alignSelf: "stretch", backgroundColor: t.fundo, borderRadius: RAIO, padding: 12, gap: 6, ...sombraCartao(t) }}>
      <Text style={{ color: t.texto2, fontSize: 12 }}>Tarefa sugerida</Text>
      <Text style={{ color: t.texto, fontSize: 16, fontWeight: "600" }}>{proposta.nome}</Text>
      {detalhes !== "" && <Text style={{ color: t.texto2 }}>{detalhes}</Text>}
      {proposta.descricao ? <Text style={{ color: t.texto }}>{proposta.descricao}</Text> : null}
      {proposta.estado === "pendente" ? (
        <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
          <Button mode="contained" accessibilityLabel={`Criar ${proposta.nome}`} disabled={ocupado} onPress={() => void agir(confirmar)}>
            Criar
          </Button>
          <Button mode="outlined" accessibilityLabel={`Descartar ${proposta.nome}`} disabled={ocupado} onPress={() => void agir(descartar)}>
            Descartar
          </Button>
        </View>
      ) : (
        <Text style={{ color: t.texto2 }}>{proposta.estado === "criada" ? "Criada" : "Descartada"}</Text>
      )}
      {erro && (
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>
          {erro}
        </Text>
      )}
    </View>
  );
}
