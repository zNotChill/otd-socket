#!/usr/bin/env bash

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$SCRIPT_DIR/OTDSocket"
cd "$SCRIPT_DIR"

RESTART=1
MAKE_ZIP=0
for arg in "$@"; do
  case "$arg" in
    --no-restart) RESTART=0 ;;
    --zip)        MAKE_ZIP=1 ;;
    -h|--help)    sed -n '2,10p' "$0"; exit 0 ;;
    *)            echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done

shopt -s nullglob
projects=("$PROJECT_DIR"/*.csproj)
shopt -u nullglob

if [ "${#projects[@]}" -ne 1 ]; then
    echo "Expected exactly one .csproj in $PROJECT_DIR, found ${#projects[@]}" >&2
    exit 1
fi

CSPROJ="${projects[0]}"
NAME="$(basename "$CSPROJ" .csproj)"
PLUGINS_DIR="${OTD_PLUGINS_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/OpenTabletDriver/Plugins}"
SERVICE="${OTD_SERVICE:-opentabletdriver}"
DEST="$PLUGINS_DIR/$NAME"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "==> Generating protocol"
cd "$SCRIPT_DIR/CodeGen/src"
bun run gen.ts
cd "$SCRIPT_DIR"

echo "==> Bundling TypeScript API"
cd "sdks/typescript"
mkdir -p dist

find src -name '*.ts' -exec sh -c '
    file="$1"
    output="dist/${file#src/}"
    mkdir -p "$(dirname "$output")"
    bun build "$file" --target browser --outdir "$(dirname "$output")"
' _ {} \;

cd "$PROJECT_DIR"
pwd
echo "==> Publishing $NAME"
dotnet publish "$CSPROJ" -c Release -o "$STAGE" --nologo -v q

echo "==> Removing OpenTabletDriver assemblies from output"
find "$STAGE" -maxdepth 1 \( -name 'OpenTabletDriver*.dll' -o -name 'OpenTabletDriver*.pdb' \) -print -delete

echo "==> Installing to $DEST"
rm -rf "$DEST"
mkdir -p "$DEST"
cp -a "$STAGE"/. "$DEST"/

if [ "$MAKE_ZIP" -eq 1 ]; then
  if ! command -v zip >/dev/null 2>&1; then
    echo "zip not found, skipping --zip" >&2
  else
    rm -f "$PROJECT_DIR/$NAME.zip"
    (cd "$STAGE" && zip -qr "$PROJECT_DIR/$NAME.zip" .)
    echo "==> Wrote $PROJECT_DIR/$NAME.zip"
  fi
fi

if [ "$RESTART" -eq 1 ]; then
  if systemctl --user cat "$SERVICE.service" >/dev/null 2>&1; then
    echo "==> Restarting $SERVICE"
    systemctl --user restart "$SERVICE.service"
  else
    echo "!! No user unit '$SERVICE.service' found, restart yourself" >&2
  fi
else
  echo "==> Skipping daemon restart"
fi

echo "==> Done"
echo "==> Listening to OTD logs"

journalctl --user-unit opentabletdriver.service -f