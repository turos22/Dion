#!/usr/bin/env bash
# Gera o APK de release assinado do app mobile (sem EAS).
set -euo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
if [[ ! -d "$ANDROID_HOME/platform-tools" ]]; then
  echo "erro: Android SDK não encontrado em $ANDROID_HOME (defina ANDROID_HOME)" >&2; exit 1
fi
if ! JAVA_HOME="$(mise where java@temurin-17 2>/dev/null)" || [[ ! -x "$JAVA_HOME/bin/java" ]]; then
  echo "erro: JDK 17 não encontrado (instale com: mise install java@temurin-17)" >&2; exit 1
fi
export JAVA_HOME PATH="$JAVA_HOME/bin:$PATH"
build_tools="$(ls -d "$ANDROID_HOME"/build-tools/* 2>/dev/null | sort -V | tail -1)"
[[ -n "$build_tools" ]] || { echo "erro: build-tools ausente em $ANDROID_HOME" >&2; exit 1; }

conf="$HOME/.config/dion"
keystore="$conf/android-release.keystore"
envfile="$conf/android-release.env"
mkdir -p "$conf"; chmod 700 "$conf"
if [[ ! -f "$keystore" ]]; then
  umask 077
  senha="$(openssl rand -hex 24)"
  printf 'DION_KEYSTORE_SENHA=%s\nDION_KEY_ALIAS=dion\n' "$senha" > "$envfile"
  DION_KEYSTORE_SENHA="$senha" keytool -genkeypair -keystore "$keystore" -alias dion \
    -keyalg RSA -keysize 4096 -validity 10000 -storetype PKCS12 \
    -storepass:env DION_KEYSTORE_SENHA -keypass:env DION_KEYSTORE_SENHA \
    -dname "CN=Dion, O=Dion" </dev/null >/dev/null
  unset senha
fi
chmod 600 "$keystore" "$envfile"
set -a; source "$envfile"; set +a
export DION_KEYSTORE="$keystore"

python3 "$raiz/scripts/icone.py" "$raiz/mobile/assets"
cd "$raiz"
CI=1 pnpm --filter mobile exec expo prebuild --platform android --clean
cd mobile/android
./gradlew --no-daemon -q assembleRelease

versao="$(node -p "require('$raiz/mobile/app.json').expo.version")"
mkdir -p "$raiz/mobile/dist"
destino="$raiz/mobile/dist/dion-$versao.apk"
cp app/build/outputs/apk/release/app-release.apk "$destino"
"$build_tools/apksigner" verify --verbose --print-certs "$destino" | grep -E '^Verified|SHA-256'
echo "APK: $destino"

if adb devices 2>/dev/null | awk 'NR>1 && $2=="device"' | grep -q .; then
  echo "Aparelho conectado. Para instalar: adb install -r $destino"
fi
