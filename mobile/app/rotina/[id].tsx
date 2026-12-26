import { Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useOnline } from "../../src/dados/leitura";
import { useAcoesRotina, useRotinas } from "../../src/dados/rotinas";
import { FormularioRotina, entradaDe } from "../../src/rotinas/FormularioRotina";
import { TelaRotina } from "../../src/rotinas/TelaRotina";
import { useTema } from "../../src/tema";

export default function EditarRotina() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const t = useTema();
  const online = useOnline();
  const consulta = useRotinas();
  const { editar, excluir } = useAcoesRotina();
  const r = consulta.data?.dados.find((x) => x.id === id);
  if (consulta.isPending) return <TelaRotina titulo="Rotina">{null}</TelaRotina>;
  if (!r) {
    return (
      <TelaRotina titulo="Rotina">
        <Text accessibilityRole="alert" style={{ color: t.atrasada }}>Rotina não encontrada.</Text>
      </TelaRotina>
    );
  }
  return (
    <TelaRotina titulo="Editar rotina">
      <FormularioRotina
        modo="editar"
        inicial={{ nome: r.nome, icone: r.icone, cor: r.cor ?? null, frase: r.frase, dias_semana: r.dias_semana, horarios: r.horarios, ativa: r.ativa }}
        online={online}
        onEnviar={async (d) => {
          await editar(id, { ...entradaDe(d), ativa: d.ativa });
          router.replace("/rotinas");
        }}
        onExcluir={async () => {
          await excluir(id);
          router.replace("/rotinas");
        }}
      />
    </TelaRotina>
  );
}
