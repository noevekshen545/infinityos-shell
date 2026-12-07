#!/usr/bin/env bash
# Rebuild the test profile's package list and pacman.conf from the pristine
# iso/ tree. Git Bash's sed can treat \r as a literal r, which silently
# truncated package names ending in r; this script avoids sed entirely.
set -euo pipefail

PROFILE="${1:-/e/infinityos-build/profile-domicile-test}"
ISO="${2:-/c/Users/infinity/Desktop/infinityos-wt/domicile/iso}"

cd "$PROFILE"

cp "$ISO/packages.x86_64" packages.x86_64
for pkg in domicile nodejs playerctl; do
  grep -qx "$pkg" packages.x86_64 || printf '%s\n' "$pkg" >> packages.x86_64
done

cp "$ISO/pacman.conf" pacman.conf
tr -d '\r' < pacman.conf > pacman.new && mv pacman.new pacman.conf
# Resumable package downloads and network retries.
if ! grep -q '^XferCommand' pacman.conf; then
  awk '/^\[options\]/{print; print "XferCommand = /usr/bin/curl -L -C - -f --retry 10 --retry-delay 5 --retry-all-errors --connect-timeout 20 --speed-time 60 --speed-limit 1024 -o %o %u"; next}1' \
    pacman.conf > pacman.new
  mv pacman.new pacman.conf
fi
# Domicile is shipped from the local `infinityos-local` repository
# (file:///repo), so the unreachable upstream repository is not added.

cp "$ISO/airootfs/root/customize_airootfs.sh" airootfs/root/customize_airootfs.sh
rm -f airootfs/usr/share/wayland-sessions/domicile.desktop
# Domicile cursor theme: includes default pointer and cursor.theme with
# Inherits=Adwaita, so the compositor always has a visible cursor. Copy the
# current script from the ISO source, not the stale packaging copy.
cp "$ISO/airootfs/usr/lib/infinityos/mkcursors.py" airootfs/usr/lib/infinityos/mkcursors.py

awk '{ if ($0 ~ /^DefaultSession=/) print "DefaultSession=infinityos-domicile.desktop"; else print }' \
  "$ISO/airootfs/etc/sddm.conf.d/10-infinityos.conf" > airootfs/etc/sddm.conf.d/10-infinityos.conf

grep -qx 'networkmanager' packages.x86_64
grep -qx 'podman' packages.x86_64
grep -qx 'pciutils' packages.x86_64
grep -qx 'usbutils' packages.x86_64
grep -qx 'domicile' packages.x86_64
grep -qx 'warpinator' packages.x86_64
if grep -qx 'docker' packages.x86_64; then
  echo "docker must not be in the Domicile profile" >&2
  exit 1
fi
if grep -q '\[domicile\]' pacman.conf; then
  echo "unexpected upstream [domicile] repository in pacman.conf" >&2
  exit 1
fi
echo "profile package list and pacman.conf restored"
