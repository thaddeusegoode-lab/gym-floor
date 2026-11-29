#!/usr/bin/env bash
# Renders assets/icons/icon.svg to the three PNG sizes the app needs
# (512, 192, and the 180 apple-touch-icon) using headless Chrome. Run from
# anywhere; paths are resolved relative to this script's location.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
ICON_DIR="$APP_DIR/assets/icons"
SVG="$ICON_DIR/icon.svg"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

render() {
  local size="$1"
  local out="$2"
  local html="$TMP_DIR/icon-$size.html"

  # The <img> is pinned to the top-left corner at the exact target pixel
  # size, on a body matching the icon's own background. Headless Chrome in
  # this sandbox ignores --window-size for layout (the viewport stays a
  # fixed ~500x757), but it still crops the final screenshot to the
  # requested --window-size, so anchoring at (0,0) guarantees the crop
  # captures the icon exactly regardless of the viewport it rendered into.
  cat > "$html" <<EOF
<!doctype html>
<html>
<head>
<style>
  html, body { margin: 0; padding: 0; background: #0E1217; }
  img { position: fixed; left: 0; top: 0; width: ${size}px; height: ${size}px; }
</style>
</head>
<body><img src="file://$SVG"></body>
</html>
EOF

  "$CHROME" \
    --headless=new \
    --disable-gpu \
    --window-size="$size,$size" \
    --screenshot="$out" \
    "file://$html" \
    > /dev/null 2>&1

  echo "rendered $out"
}

render 512 "$ICON_DIR/icon-512.png"
render 192 "$ICON_DIR/icon-192.png"
render 180 "$ICON_DIR/apple-touch-icon.png"

echo "---"
for f in icon-512.png icon-192.png apple-touch-icon.png; do
  sips -g pixelWidth -g pixelHeight "$ICON_DIR/$f"
done
