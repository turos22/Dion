import { aplicarAssinatura } from "../plugins/assinatura";

const GRADLE = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled false
        }
    }
}`;

describe("plugin de assinatura", () => {
  it("cria signingConfig release lendo variáveis de ambiente e o usa no release", () => {
    const saida = aplicarAssinatura(GRADLE);
    expect(saida).toContain('System.getenv("DION_KEYSTORE")');
    expect(saida).toMatch(/release \{\n\s+signingConfig signingConfigs\.release/);
    expect(saida).toMatch(/debug \{\n\s+signingConfig signingConfigs\.debug/);
  });

  it("é idempotente", () => {
    const uma = aplicarAssinatura(GRADLE);
    expect(aplicarAssinatura(uma)).toBe(uma);
  });

  it("falha claramente em formato inesperado", () => {
    expect(() => aplicarAssinatura("android {}")).toThrow("formato inesperado");
  });
});
