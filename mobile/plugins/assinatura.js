const { withAppBuildGradle } = require("expo/config-plugins");

const MARCA = "// dion:assinatura-release";

const BLOCO = `        release { ${MARCA}
            if (System.getenv("DION_KEYSTORE")) {
                storeFile file(System.getenv("DION_KEYSTORE"))
                storePassword System.getenv("DION_KEYSTORE_SENHA")
                keyAlias System.getenv("DION_KEY_ALIAS")
                keyPassword System.getenv("DION_KEYSTORE_SENHA")
            }
        }
`;

function aplicarAssinatura(gradle) {
  if (gradle.includes(MARCA)) return gradle;
  const comConfig = gradle.replace(/signingConfigs \{\n/, (m) => m + BLOCO);
  const release = comConfig.replace(
    /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
    "$1signingConfig signingConfigs.release",
  );
  if (release === gradle || !release.includes("signingConfig signingConfigs.release")) {
    throw new Error("assinatura: build.gradle em formato inesperado");
  }
  return release;
}

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = aplicarAssinatura(cfg.modResults.contents);
    return cfg;
  });
module.exports.aplicarAssinatura = aplicarAssinatura;
