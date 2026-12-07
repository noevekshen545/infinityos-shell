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
find /usr/share/infinityos/domicile -maxdepth 1 -type f \
  ! -name shell.js ! -name infinity-shell-mcp.mjs -delete
version=$(sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$ROOT/version.json" | head -n 1)
if [ -n "$version" ]; then
  printf '%s\n' "$version" >/usr/share/infinityos/domicile/shell.version
fi
if [ -f "$ROOT/../../tools/infinityos-update" ]; then
  install -Dm755 "$ROOT/../../tools/infinityos-update" /usr/local/bin/infinityos-update
fi
if [ -f "$ROOT/../../update/update-public.pem" ]; then
  install -Dm644 "$ROOT/../../update/update-public.pem" /etc/infinityos/update-public.pem
fi
if [ ! -f /etc/infinityos/update.json ]; then
  cat >/etc/infinityos/update.json <<'EOF'
{
  "channel": "stable",
  "manifest_urls": [
    "https://github.com/noevekshen545/infinityos-shell/releases/latest/download/manifest.json"
  ],
  "public_key": "/etc/infinityos/update-public.pem",
  "shell_path": "/usr/share/infinityos/domicile/shell.js",
  "version_path": "/usr/share/infinityos/domicile/shell.version",
  "state_dir": "/var/lib/infinityos/shell",
  "require_signature": true
}
EOF
fi

echo "installed:"
echo "  /usr/local/bin/infinity-domicile-session"
echo "  /usr/share/wayland-sessions/infinityos-domicile.desktop"
echo "  /etc/infinityos/domicile.json"
echo "  /usr/share/infinityos/domicile/shell.js"
echo
echo "Log out and pick 'InfinityOS (Domicile)' in the login screen."
echo "The Domicile package, its PAM service and xwayland-satellite are"
echo "installed by the ISO profile / distro package, not by this script."
