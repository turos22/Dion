declare const require: (m: string) => any;
const fs = require("fs");
const os = require("os");
const path = require("path");
import { AndroidConfig } from "expo/config-plugins";
import { aplicarRede, XML_REDE, escreverXmlRede } from "../plugins/rede";

describe("plugin de rede (cleartext só em dev)", () => {
  it("XML nega cleartext por padrão e permite só os hosts de dev", () => {
    expect(XML_REDE).toContain('<base-config cleartextTrafficPermitted="false"');
    for (const h of ["10.0.2.2", "localhost", "127.0.0.1"]) expect(XML_REDE).toContain(`>${h}</domain>`);
    expect(XML_REDE).toContain('<domain-config cleartextTrafficPermitted="true">');
  });
  it("escreve res/xml/network_security_config.xml de forma idempotente", () => {
    const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "rede-"));
    escreverXmlRede(raiz);
    escreverXmlRede(raiz);
    const f = path.join(raiz, "app/src/main/res/xml/network_security_config.xml");
    expect(fs.readFileSync(f, "utf8")).toBe(XML_REDE);
  });
  it("define android:networkSecurityConfig no <application> sem usesCleartextTraffic", () => {
    const manifesto: any = { manifest: { application: [{ $: { "android:name": ".MainApplication" } }] } };
    aplicarRede(manifesto);
    aplicarRede(manifesto);
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(manifesto);
    expect(app.$["android:networkSecurityConfig"]).toBe("@xml/network_security_config");
    expect((app.$ as any)["android:usesCleartextTraffic"]).toBeUndefined();
  });
});
