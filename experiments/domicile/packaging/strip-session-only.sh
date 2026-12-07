#!/usr/bin/env bash
# Remove the legacy desktop session/compositor from the Domicile profile,
# while keeping `infinity-shell` as the compatibility host for old app modules.
# Run from the profile root, or pass the profile directory as $1.
set -euo pipefail

PROFILE="${1:-/e/infinityos-build/profile-domicile-test}"
cd "$PROFILE"

FILES=(
  "airootfs/usr/local/bin/infinityos-session"
  "airootfs/usr/local/bin/infinityos-session-shojiwm"
  "airootfs/usr/local/bin/infinityos-session-start"
  "airootfs/usr/local/bin/infinityos-waybar-workspaces"
  "airootfs/usr/local/bin/infinityos-idle-shojiwm"
  "airootfs/usr/bin/infinity-install-shojiwm"
  "airootfs/usr/bin/shoji_wm"
  "airootfs/usr/lib/shojiwm"
  "airootfs/usr/lib/infinityos/wait-hyprland"
  "airootfs/usr/share/wayland-sessions/infinityos-shojiwm.desktop"
  "airootfs/usr/share/xdg-desktop-portal/hyprland-portals.conf"
  "airootfs/usr/share/xdg-desktop-portal/shojiwm-portals.conf"
  "airootfs/etc/pam.d/hyprlock"
  "airootfs/etc/skel/.config/shojiwm"
  "airootfs/etc/skel/.config/hypr"
  "airootfs/etc/skel/.config/waybar"
  "airootfs/etc/skel/.config/fuzzel"
  "airootfs/home/infinity/.config/shojiwm"
  "airootfs/home/infinity/.config/hypr"
  "airootfs/home/infinity/.config/waybar"
  "airootfs/home/infinity/.config/fuzzel"
)

for path in "${FILES[@]}"; do
  if [ -e "$path" ]; then
    echo "remove $path"
    rm -rf -- "$path"
  fi
done

for unit in \
  infinity-shell.service \
  infinityos-autostart.service \
  infinityos-session.target \
  infinityos-session-shojiwm.service \
  infinityos-shojiwm.target \
  shojiwm-idle.service \
  shojiwm-shell.service \
  shojiwm-waybar.service; do
  for dir in \
    airootfs/etc/systemd/system \
    airootfs/usr/lib/systemd/system \
    airootfs/etc/systemd/user \
    airootfs/usr/lib/systemd/user; do
    if [ -e "$dir/$unit" ]; then
      echo "remove $dir/$unit"
      rm -f -- "$dir/$unit"
    fi
  done
done

# The user-facing Domicile session remains in wayland-sessions.
if [ ! -f airootfs/usr/share/wayland-sessions/infinityos-domicile.desktop ]; then
  echo "missing Domicile session desktop file" >&2
  exit 1
fi

echo "legacy session removed; infinity-shell app host is kept for old modules"
