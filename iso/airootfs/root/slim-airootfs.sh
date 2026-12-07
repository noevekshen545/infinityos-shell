#!/usr/bin/env bash
# Обрезка airootfs под живую/установленную систему: только то, что не участвует
# в работе Hyprland, оболочки и приложений. Пути строятся от $ROOTDIR, поэтому
# скрипт запускается и изнутри chroot (full-сборка), и снаружи (soft-сборка).
set -uo pipefail

ROOTDIR="${ROOTDIR:-/}"
p() { printf '%s' "$ROOTDIR$1"; }

freed_start=$(du -sk "$(p /usr)" 2>/dev/null | cut -f1)

# Документация и справочные страницы: на диске 0 полезной нагрузки нет.
rm -rf "$(p /usr/share/doc)" "$(p /usr/share/man)" \
       "$(p /usr/share/gtk-doc)" "$(p /usr/share/devhelp)" \
       "$(p /usr/share/info)"

# Заголовки и шаблоны сборочных систем: нужны только при компиляции из исходников.
# /usr/src тоже только для сборки, поэтому каталог в образ не попадает.
rm -rf "$(p /usr/include)" "$(p /usr/lib/pkgconfig)" \
       "$(p /usr/share/aclocal)" "$(p /usr/share/cmake)" \
       "$(p /usr/lib/cmake)" "$(p /usr/src)"

# Локали: оставляем ru (интерфейс) и en (fallback), остальные .mo никем не читаются.
if [ -d "$(p /usr/share/locale)" ]; then
    find "$(p /usr/share/locale)" -mindepth 1 -maxdepth 1 -type d \
        ! -name 'ru*' ! -name 'en*' -exec rm -rf {} +
fi

# Кэши и временные данные, попадающие в squashfs.
rm -rf "$(p /var/cache/pacman/pkg)" "$(p /var/tmp)" \
       "$(p /usr/lib/python3.14/test)" "$(p /usr/lib/python3.14/site-packages/test)"
find "$(p /usr)" "$(p /opt)" -type d -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null

freed_end=$(du -sk "$(p /usr)" 2>/dev/null | cut -f1)
if [ -n "$freed_start" ] && [ -n "$freed_end" ]; then
    echo "[slim] /usr: $((freed_start / 1024)) MiB -> $((freed_end / 1024)) MiB"
fi
