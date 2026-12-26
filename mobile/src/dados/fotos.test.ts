import * as manipulador from "expo-image-manipulator";
import { launchImageLibraryAsync } from "expo-image-picker";
import { dimensaoReduzida, escolherFoto, urlFoto } from "./fotos";

describe("dimensaoReduzida", () => {
  it("não mexe em foto pequena", () => {
    expect(dimensaoReduzida(800, 600)).toBeNull();
    expect(dimensaoReduzida(1024, 1024)).toBeNull();
  });
  it("limita o lado maior a 1024", () => {
    expect(dimensaoReduzida(4000, 3000)).toEqual({ width: 1024 });
    expect(dimensaoReduzida(3000, 4000)).toEqual({ height: 1024 });
  });
});

describe("urlFoto", () => {
  it("só existe com versão, e a versão entra na URL", () => {
    expect(urlFoto("https://d/api/v1", { id: "s1", foto_versao: null })).toBeNull();
    expect(urlFoto("https://d/api/v1", { id: "s1", foto_versao: "abc" })).toBe("https://d/api/v1/setores/s1/foto?v=abc");
  });
});

const { chamadas } = manipulador as unknown as { chamadas: unknown[] };

describe("escolherFoto", () => {
  beforeEach(() => {
    chamadas.length = 0;
  });
  it("cancelado devolve null", async () => {
    expect(await escolherFoto()).toBeNull();
  });
  it("reduz e salva em JPEG 0,8", async () => {
    (launchImageLibraryAsync as jest.Mock).mockResolvedValueOnce({ canceled: false, assets: [{ uri: "file:///a.png", width: 2048, height: 1000 }] });
    expect(await escolherFoto()).toBe("file:///a.png.reduzida.jpg");
    expect(chamadas[0]).toEqual({ uri: "file:///a.png", resize: { width: 1024 }, salvar: { compress: 0.8, format: "jpeg" } });
  });
});
