#!/bin/sh
# List (and with --apply remove) the legacy desktop stack that the Domicile
# profile does not use. Dry-run by default: it is deliberately noisy so a
# human can check what else in the ISO still depends on these packages.
#
#   sudo ./strip-legacy.sh             # list
#   sudo ./strip-legacy.sh --apply     # remove files and units only
#
# Packages are removed by pacman only with --packages as well:
#   sudo ./strip-legacy.sh --apply --packages
set -eu

APPLY=0
PACKAGES=0
for arg in "$@"; do
  case "$arg" in
    --apply) APPLY=1 ;;
    --packages) PACKAGES=1 ;;
    *) echo "usage: $0 [--apply] [--packages]" >&2; exit 2 ;;
  esac
done

FILES="
/usr/local/bin/infinity-shell
/usr/local/bin/infinityos-session-shojiwm
/usr/local/bin/infinityos-waybar-workspaces
/usr/lib/infinityos/shell
/usr/share/infinityos/shell
/usr/share/wayland-sessions/infinityos-shojiwm.desktop
/etc/skel/.config/shojiwm
/etc/skel/.config/hypr
/etc/skel/.config/waybar
"
UNITS="
infinity-shell.service
infinityos-shojiwm.target
infinityos-autostart.service
infinityos-session-shojiwm.service
"
PACKAGE_LIST="
waybar
swaylock
swayidle
shojiwm
hyprpaper
hypridle
hyprlock
fuzzel
"

echo "== files =="
for path in $FILES; do
  if [ -e "$path" ]; then
    echo "  $path"
    [ "$APPLY" -eq 1 ] && rm -rf -- "$path"
  fi
done

echo "== systemd units =="
for unit in $UNITS; do
  if [ -e "/etc/systemd/system/$unit" ] || [ -e "/usr/lib/systemd/system/$unit" ]; then
    echo "  $unit"
    if [ "$APPLY" -eq 1 ]; then
      systemctl disable --now "$unit" 2>/dev/null || true
      rm -f "/etc/systemd/system/$unit" "/usr/lib/systemd/system/$unit"
    fi
  fi
done

if [ "$PACKAGES" -eq 1 ]; then
  echo "== packages =="
  for package in $PACKAGE_LIST; do
    if pacman -Q "$package" >/dev/null 2>&1; then
      echo "  $package"
      [ "$APPLY" -eq 1 ] && pacman -Rns --noconfirm "$package" || true
    fi
  done
  if [ "$APPLY" -eq 1 ]; then
    systemctl daemon-reload || true
  fi
else
  echo
  echo "packages were not touched; rerun with --packages to remove them."
fi

echo
if [ "$APPLY" -eq 0 ]; then
  echo "dry-run: nothing changed. Use --apply to remove files/units."
else
  echo "done. Rebuild the Domicile ISO profile from a clean airootfs."
fi
