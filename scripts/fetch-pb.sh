#!/bin/sh
# Descarga el binario de PocketBase de la versión fijada para el sistema del host
# (macOS o Linux, amd64 o arm64) en .cache/pocketbase/, verificando el sha256.
# Sirve para iterar los tests de integración fuera de Docker:
#   sh scripts/fetch-pb.sh && PB_BIN=.cache/pocketbase/pocketbase pnpm test:integration
# La referencia sigue siendo `make test-integration`, que usa el binario de la imagen.
set -eu

PB_VERSION=0.40.5

os=$(uname -s | tr '[:upper:]' '[:lower:]')
case "$(uname -m)" in
  x86_64 | amd64) arch=amd64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) echo "Arquitectura no soportada: $(uname -m)" >&2; exit 1 ;;
esac

# sha256 de checksums.txt del release v0.40.5.
case "${os}_${arch}" in
  darwin_amd64) sha=3640f0c4d9e0e5a47e321f10ddf6698508d4f20721bcf5dfb7c4192835e5105f ;;
  darwin_arm64) sha=d9a176e0491bc825fff88c2a4edffb07307f785ac2bd9710e82c5d223669fc17 ;;
  linux_amd64) sha=1dbea1b01eb3dfe64953513859d01e759c96650c4e3264fa4eecd54b769382e4 ;;
  linux_arm64) sha=570baa1c45d2fb92fc0073582b945ca0ece03cbf9837ccabf49a222f99dd02e3 ;;
  *) echo "Sistema no soportado: ${os}_${arch}" >&2; exit 1 ;;
esac

dest=.cache/pocketbase
if [ -x "$dest/pocketbase" ] && "$dest/pocketbase" --version 2>/dev/null | grep -q "$PB_VERSION"; then
  echo "PocketBase $PB_VERSION ya está en $dest/pocketbase"
  exit 0
fi

zip="pocketbase_${PB_VERSION}_${os}_${arch}.zip"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

curl -fsSL -o "$tmp/$zip" "https://github.com/pocketbase/pocketbase/releases/download/v${PB_VERSION}/${zip}"
if command -v sha256sum >/dev/null 2>&1; then
  got=$(sha256sum "$tmp/$zip" | cut -d' ' -f1)
else
  got=$(shasum -a 256 "$tmp/$zip" | cut -d' ' -f1)
fi
if [ "$got" != "$sha" ]; then
  echo "Checksum inválido para $zip: esperado $sha, obtenido $got" >&2
  exit 1
fi

mkdir -p "$dest"
unzip -o -q "$tmp/$zip" pocketbase -d "$dest"
chmod +x "$dest/pocketbase"
"$dest/pocketbase" --version
