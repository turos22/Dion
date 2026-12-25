const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require("expo/config-plugins");

const XML_REDE = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config cleartextTrafficPermitted="false" />
    <domain-config cleartextTrafficPermitted="true">
        <domain includeSubdomains="false">10.0.2.2</domain>
        <domain includeSubdomains="false">localhost</domain>
        <domain includeSubdomains="false">127.0.0.1</domain>
    </domain-config>
</network-security-config>
`;

function escreverXmlRede(raizAndroid) {
  const dir = path.join(raizAndroid, "app/src/main/res/xml");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "network_security_config.xml"), XML_REDE);
}

function aplicarRede(manifesto) {
  const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifesto);
  app.$["android:networkSecurityConfig"] = "@xml/network_security_config";
  return manifesto;
}

module.exports = (config) => {
  config = withAndroidManifest(config, (cfg) => {
    cfg.modResults = aplicarRede(cfg.modResults);
    return cfg;
  });
  return withDangerousMod(config, [
    "android",
    (cfg) => {
      escreverXmlRede(cfg.modRequest.platformProjectRoot);
      return cfg;
    },
  ]);
};
module.exports.aplicarRede = aplicarRede;
module.exports.escreverXmlRede = escreverXmlRede;
module.exports.XML_REDE = XML_REDE;
