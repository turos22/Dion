# Task 10: relatório. Status: BLOCKED (disco cheio)

## Bloqueio
`scripts/apk.sh` rodou até o Gradle, que tentou baixar o NDK 27.1.12297006 (exigido pelo RN 0.88) e falhou:
"Não há espaço disponível no dispositivo". `df -h /` → 150G, 142G usados, **245M livres**.
NDK + build + AVD precisam de uns 6 a 8 GB. Não apaguei nada do usuário. Maiores caches em ~/.cache:
vscode-cpptools 5,2G, huggingface 5,0G, JetBrains 3,3G, mozilla 1,6G, go-build 1,5G (`go clean -cache` é seguro).
Limpei só o que eu criei (NDK parcial, mobile/android). Não gerei APK, não rodei o emulador nem os Steps 2 e 3, e não fiz commit.

## Feito (sem commit)
- Peers: `react-dom` 19.3.0 e `@react-native/metro-config` 0.88.2 fixados no mobile. `expo install --check` ainda acusa:
  `typescript@5.9.3 - expected version: ~6.0.3` (não mudei, porque afeta o workspace inteiro; precisa de decisão).
- `mobile/app.json`: package `dev.dion.app`, ícone, ícone adaptativo e splash `#1F4FE0`, plugin `./plugins/assinatura`.
- `scripts/icone.py`: gera os PNGs da bússola só com a stdlib. PNGs em mobile/assets/.
- `mobile/plugins/assinatura.js`: config plugin idempotente que cria `signingConfigs.release` a partir de
  DION_KEYSTORE / DION_KEYSTORE_SENHA / DION_KEY_ALIAS e o usa no buildType release.
- `scripts/apk.sh`: ANDROID_HOME (padrão ~/Android/Sdk) e JDK 17 via mise, com erro claro se faltar; keystore PKCS12
  e senha aleatória em ~/.config/dion (600, dir 700), sem imprimir a senha; prebuild --clean; assembleRelease;
  copia para mobile/dist/dion-<versao>.apk; apksigner verify; só sugere o adb install.
- .gitignore: mobile/android/, mobile/ios/, *.keystore, *.jks.
- A keystore já foi gerada em ~/.config/dion/android-release.keystore (reaproveitada nas próximas execuções).

## TDD (plugin)
RED (`jest testes/assinatura.test.ts`, com o plugin ausente): Cannot find module, Test Suites: 1 failed.
Ressalva: o plugin foi escrito antes e retirado de lugar para o RED.
GREEN: 3 passed. Suíte mobile: 16 suites, 106 testes passando; `tsc --noEmit` limpo.

## Pendente após liberar espaço
Rodar scripts/apk.sh, aapt (package e permissões), smoke no emulador, pnpm -r test, e2e, go test, e o commit.

## Resume report (2026-12-25)
- Disco: 19G livres antes do build. `scripts/apk.sh` rc=0 → mobile/dist/dion-0.1.0.apk.
- apksigner verify: OK (v2). Cert SHA-256 d793cdb0e8e45915dd2c951f3f1d7b7edbf9da0754c97a3c9b0996f42be9c826.
- aapt: package dev.dion.app, versionCode 1, versionName 0.1.0, compileSdk 37.
- Permissões: POST_NOTIFICATIONS presente; SCHEDULE_EXACT_ALARM e USE_EXACT_ALARM ausentes.
- pnpm -r test: tudo verde (api 14, offline 37, nucleo 24, web 79, mobile 106). tsc --noEmit limpo. TypeScript mantido em 5.9.3.
- Gradle daemon parado. Commit "build(mobile): ..." sem android/, dist/, keystore nem env.
- Pendente: smoke no emulador (etapa separada).

## Fix report (smoke)

1. Cleartext: plugin `mobile/plugins/rede.js` (withAndroidManifest define `android:networkSecurityConfig="@xml/network_security_config"` no `<application>`; withDangerousMod grava `res/xml/network_security_config.xml` com base-config cleartext=false e domain-config cleartext=true só para 10.0.2.2, localhost, 127.0.0.1). Sem usesCleartextTraffic global. Registrado em app.json. Teste `mobile/testes/rede.test.ts` (idempotência incluída).
2. Mensagem: `mobile/src/comum/mensagemDeErro.ts` agora devolve "Não foi possível conectar ao servidor." para TypeError (inclusive de outro realm, por name), message "Network request failed"/"Failed to fetch" e codigo `sessao_indisponivel` (503). Teste `src/comum/mensagemDeErro.test.ts`.
   RED (antes do código): `Tests: 3 failed, 2 passed, 5 total` (mensagemDeErro) e `Cannot find module '../plugins/rede'` (rede). GREEN: `pnpm -r test` verde (mobile 18 suítes/114 testes, web 79), `pnpm build` (tsc) mobile sem erro.
3. APK rebuild (apk-build-2.log, rc=0): apksigner verify OK; manifesto contém `android:networkSecurityConfig(0x01010527)=@0x7f140005`, sem usesCleartextTraffic; permissões: POST_NOTIFICATIONS presente, 0 EXACT_ALARM; gradle daemon parado.
