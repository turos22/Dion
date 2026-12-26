import { useState } from "react";
import { Pressable, Switch, Text, View } from "react-native";
import { Campo } from "../../src/comum/Campo";
import { Botao, MensagemErro } from "../../src/comum/Botao";
import { AvisoOffline } from "../../src/comum/AvisoOffline";
import { useOnline } from "../../src/dados/leitura";
import { usePreferencias, useSalvarPreferencias, type Preferencias } from "../../src/dados/preferencias";
import { usePermissaoNegada } from "../../src/notificacoes/permissao";
import { RAIO, aplicarTema, useTema, type Tema } from "../../src/tema";
import { Subtela } from "../../src/configuracoes/Subtela";
import { Ok } from "../../src/configuracoes/Ok";
import { mensagem } from "../../src/configuracoes/mensagem";

const TEMAS: { valor: Tema; rotulo: string }[] = [
  { valor: "sistema", rotulo: "Sistema" },
  { valor: "claro", rotulo: "Claro" },
  { valor: "escuro", rotulo: "Escuro" },
];

function fusoValido(fuso: string) {
  try {
    new Intl.DateTimeFormat("pt-BR", { timeZone: fuso });
    return true;
  } catch {
    return false;
  }
}

function PreferenciasForm({ inicial, online }: { inicial: Preferencias; online: boolean }) {
  const t = useTema();
  const salvar = useSalvarPreferencias();
  const [prefs, setPrefs] = useState(inicial);
  const [salvo, setSalvo] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const negada = usePermissaoNegada();

  const escolherTema = async (tema: Tema) => {
    const anterior = prefs.tema;
    setPrefs((p) => ({ ...p, tema }));
    aplicarTema(tema);
    setErro(null);
    try {
      setSalvo(await salvar({ ...salvo, tema }, false));
    } catch (x) {
      setPrefs((p) => ({ ...p, tema: anterior }));
      aplicarTema(anterior);
      setErro(mensagem(x, "Não foi possível salvar o tema. Tente de novo."));
    }
  };

  const enviar = async () => {
    setErro(null);
    setOk(false);
    const fuso = prefs.fuso.trim();
    if (!fusoValido(fuso)) return setErro("Fuso horário inválido.");
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(prefs.resumo_horario)) return setErro("Use o horário no formato HH:MM.");
    try {
      setSalvo(await salvar({ ...prefs, fuso }, fuso !== salvo.fuso));
      setOk(true);
    } catch (x) {
      setErro(mensagem(x, "Não foi possível salvar as preferências. Tente de novo."));
    }
  };

  return (
    <Subtela titulo="Preferências" testID="tela-preferencias">
      <AvisoOffline />
      <Campo rotulo="Fuso horário" value={prefs.fuso} onChangeText={(fuso) => setPrefs({ ...prefs, fuso })} autoCapitalize="none" />
      <Text style={{ color: t.texto2, fontSize: 13 }}>Tema</Text>
      <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
        {TEMAS.map((x) => {
          const marcado = prefs.tema === x.valor;
          return (
            <Pressable
              key={x.valor}
              accessibilityRole="radio"
              accessibilityLabel={x.rotulo}
              accessibilityState={{ checked: marcado, disabled: !online }}
              disabled={!online}
              onPress={() => void escolherTema(x.valor)}
              style={{ borderRadius: RAIO, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: marcado ? t.primaria : t.superficieSuave }}
            >
              <Text style={{ color: marcado ? "#FFFFFF" : t.texto, fontWeight: "600" }}>{x.rotulo}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: t.texto }}>Resumo da manhã</Text>
        <Switch accessibilityLabel="Resumo da manhã" value={prefs.resumo_ativo} onValueChange={(resumo_ativo) => setPrefs({ ...prefs, resumo_ativo })} />
      </View>
      {negada && <Text style={{ color: t.texto2, fontSize: 13 }}>Notificações desativadas no Android</Text>}
      <Campo rotulo="Horário do resumo" value={prefs.resumo_horario} onChangeText={(resumo_horario) => setPrefs({ ...prefs, resumo_horario })} keyboardType="numbers-and-punctuation" />
      {erro && <MensagemErro texto={erro} />}
      {ok && <Ok texto="Preferências salvas." />}
      <Botao texto="Salvar preferências" aoTocar={() => void enviar()} desabilitado={!online} />
    </Subtela>
  );
}

export default function Preferencias_() {
  const online = useOnline();
  const prefs = usePreferencias();
  if (!prefs.data) {
    return (
      <Subtela titulo="Preferências" testID="tela-preferencias">
        <AvisoOffline />
      </Subtela>
    );
  }
  return <PreferenciasForm inicial={prefs.data.dados} online={online} />;
}
