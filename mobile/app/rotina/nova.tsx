import { useLocalSearchParams, useRouter } from "expo-router";
import { useOnline } from "../../src/dados/leitura";
import { useAcoesRotina } from "../../src/dados/rotinas";
import { FormularioRotina, entradaDe, rotinaVazia } from "../../src/rotinas/FormularioRotina";
import { modeloPorNome } from "../../src/rotinas/modelos";
import { TelaRotina } from "../../src/rotinas/TelaRotina";

export default function NovaRotina() {
  const { modelo } = useLocalSearchParams<{ modelo?: string }>();
  const router = useRouter();
  const online = useOnline();
  const { criar } = useAcoesRotina();
  const m = modelo ? modeloPorNome(modelo) : undefined;
  const inicial = { ...rotinaVazia(), ...(m ? { nome: m.nome, icone: m.icone, frase: m.frase, horarios: m.horarios } : {}) };
  return (
    <TelaRotina titulo="Nova rotina">
      <FormularioRotina
        key={modelo ?? ""}
        modo="criar"
        inicial={inicial}
        online={online}
        onEnviar={async (d) => {
          await criar(entradaDe(d));
          router.replace("/rotinas");
        }}
      />
    </TelaRotina>
  );
}
