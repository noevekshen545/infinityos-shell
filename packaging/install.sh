#!/bin/sh
# Install the InfinityOS Domicile shell and its session file.
#
#   sudo ./install.sh
#
# Run `npm run build` first: this installs dist/shell.js, not the source.
set -eu

if [ "$(id -u)" -ne 0 ]; then
  echo "install.sh: run as root (sudo ./install.sh)" >&2
  exit 1
fi

HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$HERE/.." && pwd)

if [ ! -f "$ROOT/dist/shell.js" ]; then
  echo "install.sh: $ROOT/dist/shell.js missing; run npm run build first" >&2
  exit 1
fi

install -Dm755 "$HERE/infinity-domicile-session" /usr/local/bin/infinity-domicile-session
install -Dm644 "$HERE/infinityos-domicile.desktop" /usr/share/wayland-sessions/infinityos-domicile.desktop
install -Dm644 "$HERE/domicile.json" /etc/infinityos/domicile.json
install -Dm644 "$ROOT/dist/shell.js" /usr/share/infinityos/domicile/shell.js
# Anything next to the module is served to the shell; keep only what it needs.
find /usr/share/infinityos/domicile -maxdepth 1 -type f ! -name shell.js -delete

echo "installed:"
echo "  /usr/local/bin/infinity-domicile-session"
echo "  /usr/share/wayland-sessions/infinityos-domicile.desktop"
echo "  /etc/infinityos/domicile.json"
echo "  /usr/share/infinityos/domicile/shell.js"
echo
echo "Log out and pick 'InfinityOS (Domicile)' in the login screen."
echo "The Domicile package, its PAM service and xwayland-satellite are"
echo "installed by the ISO profile / distro package, not by this script."
