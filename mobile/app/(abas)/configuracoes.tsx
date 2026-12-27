import { useState } from "react";
import { Text } from "react-native";
import { Card, List } from "react-native-paper";
import { useRouter } from "expo-router";
import { Tela } from "../../src/comum/Tela";
import { useEspacoAbas } from "../../src/comum/BarraAbas";
import { useDion } from "../../src/contexto";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { PainelFila } from "../../src/comum/PainelFila";
import { Confirmacao } from "../../src/comum/Confirmacao";
import { useEu } from "../../src/dados/preferencias";
import { useSair } from "../../src/configuracoes/useSair";
import { useTema } from "../../src/tema";

const VERMELHO = "#DC2626";

function Perfil() {
  const t = useTema();
  const eu = useEu().data;
  if (!eu) return null;
  return (
    <Card mode="outlined" style={{ backgroundColor: t.fundo, borderColor: t.divisoria }}>
      <Card.Content style={{ gap: 4 }}>
        <Text style={{ color: t.texto, fontWeight: "700", fontSize: 16 }}>{eu.nome}</Text>
        <Text style={{ color: t.texto2 }}>{eu.email}</Text>
      </Card.Content>
    </Card>
  );
}

function Sair() {
  const { fila } = useDion();
  const sair = useSair();
  const [pendentes, setPendentes] = useState<number | null>(null);
  const [saindo, setSaindo] = useState(false);

  const executar = () => {
    setSaindo(true);
    void sair();
  };
  const pedir = async () => {
    const n = (await fila.listar()).length;
    if (n > 0) setPendentes(n);
    else executar();
  };

  return (
    <>
      <List.Item
        title="Sair"
        titleStyle={{ color: VERMELHO, fontWeight: "600" }}
        left={(p) => <List.Icon {...p} color={VERMELHO} icon="logout" />}
        accessibilityRole="button"
        accessibilityLabel="Sair"
        disabled={saindo}
        onPress={() => void pedir()}
      />
      {pendentes !== null && (
        <Confirmacao
          titulo={`${pendentes} ${pendentes === 1 ? "item ainda não enviado será perdido" : "itens ainda não enviados serão perdidos"}. Sair mesmo assim?`}
          itens={[]}
          onCancelar={() => setPendentes(null)}
          onConfirmar={() => {
            setPendentes(null);
            executar();
          }}
        />
      )}
    </>
  );
}

export default function Configuracoes() {
  const espacoAbas = useEspacoAbas();
  const t = useTema();
  const router = useRouter();
  const itens = [
    { titulo: "Trocar senha", icone: "lock-outline", rota: "/configuracoes/senha" },
    { titulo: "Preferências", icone: "tune-variant", rota: "/configuracoes/preferencias" },
    { titulo: "Integrações", icone: "calendar-sync-outline", rota: "/configuracoes/integracoes" },
    { titulo: "Tokens de acesso", icone: "key-variant", rota: "/configuracoes/tokens" },
    { titulo: "Servidor", icone: "server-network", rota: "/configuracoes/servidor" },
  ] as const;
  return (
    <Tela testID="tela-configuracoes" estiloConteudo={{ padding: 16, paddingTop: 24, gap: 12, paddingBottom: espacoAbas }}>
      <Text accessibilityRole="header" style={{ color: t.texto, fontSize: 22, fontWeight: "700" }}>
        Configurações
      </Text>
      <AvisoOffline />
      <PainelFila />
      <Perfil />
      <List.Section>
        {itens.map((i) => (
          <List.Item
            key={i.rota}
            title={i.titulo}
            titleStyle={{ color: t.texto }}
            left={(p) => <List.Icon {...p} icon={i.icone} />}
            right={(p) => <List.Icon {...p} icon="chevron-right" />}
            accessibilityRole="button"
            accessibilityLabel={i.titulo}
            onPress={() => router.push(i.rota)}
          />
        ))}
        <Sair />
      </List.Section>
    </Tela>
  );
}
