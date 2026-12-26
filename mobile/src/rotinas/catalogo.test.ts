import glifos from "@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/MaterialCommunityIcons.json";
import { ICONES, iconeDe } from "./catalogo";
import { GRUPOS_MODELOS } from "./modelos";

describe("catálogo de ícones", () => {
  it("tem cerca de 40 chaves, todas do MaterialCommunityIcons e sem repetição", () => {
    expect(ICONES.length).toBeGreaterThanOrEqual(38);
    expect(new Set(ICONES).size).toBe(ICONES.length);
    for (const i of ICONES) expect(glifos).toHaveProperty(i);
  });
  it("chave desconhecida cai num ícone padrão", () => {
    expect(iconeDe("nao-existe")).toBe("repeat");
    expect(iconeDe("tooth")).toBe("tooth");
  });
});

describe("modelos", () => {
  it("grupos Saúde, Mente e Vida com os modelos do design", () => {
    expect(GRUPOS_MODELOS.map((g) => [g.nome, g.modelos.length])).toEqual([["Saúde", 7], ["Mente", 3], ["Vida", 4]]);
    for (const m of GRUPOS_MODELOS.flatMap((g) => g.modelos)) {
      expect(ICONES).toContain(m.icone);
      expect(m.nome.length).toBeGreaterThan(0);
    }
  });
});
