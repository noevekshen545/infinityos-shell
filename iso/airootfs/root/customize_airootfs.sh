#!/usr/bin/env bash
set -euo pipefail

# BUG-23: tty в списке групп — чтобы infinityos-session мог писать маркеры
# INFINITYOS: в /dev/ttyS0 (устройство root:tty 0660). Без этого условия
# `[ -w /dev/ttyS0 ]` всегда false и serial-диагностика в live-сеансе молчит.
#
# DRM/GPU: Domicile opens /dev/dri/card* and renderD* directly on real
# hardware.  The groups must exist before useradd, and the live user must be
# in them: without video/render the engine cannot become DRM master and falls
# back with "the engine is taking the drm platform" / a blank screen.
for _group in tty video render input audio power network storage optical rfkill kvm; do
    getent group "$_group" >/dev/null 2>&1 || groupadd -r "$_group"
done
useradd -m -u 1000 -G wheel,tty,video,render,input,audio,power,network,storage,optical,rfkill,kvm -s /bin/zsh infinity

# Git/Windows checkouts can add a UTF-8 BOM or CRLF to launcher scripts. A BOM
# before #! makes exec fail with a confusing "/bin/sh: No such file" error, and
# CRLF breaks the shebang too. Normalise the session entry points at build time.
for _script in \
    /usr/local/bin/infinity-domicile-session \
    /usr/local/bin/infinityos-domicile-autostart \
    /usr/local/bin/infinityos-session \
    /usr/local/bin/infinityos-display-guard \
    /etc/skel/.bash_profile /etc/skel/.zprofile \
    /home/infinity/.bash_profile /home/infinity/.zprofile; do
    [ -f "$_script" ] || continue
    sed -i -e '1s/^\xEF\xBB\xBF//' -e 's/\r$//' "$_script" 2>/dev/null || true
done
# Bluetooth: сервис должен быть включён в live-сессии (иначе модуль в оболочке
# показывает «недоступно», хотя адаптер есть). systemctl в chroot может не
# сработать — дублируем симлинком.
systemctl enable bluetooth.service 2>/dev/null || true
if [ ! -e /etc/systemd/system/multi-user.target.wants/bluetooth.service ]; then
    mkdir -p /etc/systemd/system/multi-user.target.wants
    ln -sf /usr/lib/systemd/system/bluetooth.service \
        /etc/systemd/system/multi-user.target.wants/bluetooth.service 2>/dev/null || true
fi

# Desktop tuning services. systemctl enable is the primary path; the symlink
# fallback keeps the same units enabled when the chroot cannot talk to systemd.
enable_unit() {
    _unit="$1"
    [ -e "/usr/lib/systemd/system/$_unit" ] || return 0
    if systemctl enable "$_unit" >/dev/null 2>&1; then
        return 0
    fi
    case "$_unit" in
        *.timer) _want="timers.target.wants" ;;
        *) _want="multi-user.target.wants" ;;
    esac
    mkdir -p "/etc/systemd/system/$_want"
    ln -sf "/usr/lib/systemd/system/$_unit" "/etc/systemd/system/$_want/$_unit" 2>/dev/null || true
}
for _unit in fstrim.timer systemd-oomd.service ananicy-cpp.service power-profiles-daemon.service thermald.service fwupd-refresh.timer apparmor.service infinityos-firewall.service cronie.service infinityos-gpu-load.service infinityos-nvidia-load.service rtkit-daemon.service infinityos-display-guard.service; do
    enable_unit "$_unit"
done

# Rust-демон монитора: user-юнит включаем симлинком (systemctl --user в chroot
# не работает). Сам бинарь компилируется build.sh и кладётся в airootfs.
mkdir -p /etc/systemd/user/default.target.wants
ln -sf /usr/lib/systemd/user/infinity-monitor.service \
    /etc/systemd/user/default.target.wants/infinity-monitor.service 2>/dev/null || true
chmod 0755 /usr/lib/infinityos/monitor/infinity-monitor 2>/dev/null || true
chmod 0755 /usr/bin/infinity-photos 2>/dev/null || true
chmod 0755 /usr/lib/infinityos/polkit-agent /usr/lib/infinityos/xembedsniproxy \
    /usr/lib/infinityos/ime 2>/dev/null || true
# Экспериментальный ISO: scx_lavd ставится только с linux-zen.  The
# Optimization Center enables it on request, so it is not pulled into
# multi-user.target here; `systemctl enable` creates the symlink when the user
# turns the scheduler on.
# Только экспериментальный zen-образ: serial-getty для автотестов.
if [ -f /etc/infinityos-zen ]; then
    mkdir -p /etc/systemd/system/getty.target.wants
    ln -sf /usr/lib/systemd/system/serial-getty@.service \
        /etc/systemd/system/getty.target.wants/serial-getty@ttyS0.service 2>/dev/null || true
    # The marker stays in the image so the Zen build can be identified.
    # Automated VM self-test / AutoFDO profile collection. It is inert unless
    # the kernel command line contains infinityos.selftest=1.
    chmod 0755 /usr/local/bin/infinityos-selftest 2>/dev/null || true
    chmod 0755 /usr/local/bin/dkms-make /usr/local/bin/dkms-llvm-patch 2>/dev/null || true
    mkdir -p /etc/systemd/system/multi-user.target.wants
    ln -sf /usr/lib/systemd/system/infinityos-selftest.service \
        /etc/systemd/system/multi-user.target.wants/infinityos-selftest.service 2>/dev/null || true
fi
passwd -d infinity
chown -R 1000:1000 /home/infinity

# ClamAV on-access: prepare the configuration, but never start the scanner at
# boot.  The Security Center starts clamd + clamonacc only after freshclam has
# downloaded signatures.  Quarantine stays inside the InfinityOS state dir and
# is visible in the Antivirus tab.
if [ -f /etc/clamav/clamd.conf ]; then
    sed -i \
        -e 's|^#OnAccessIncludePath /home|OnAccessIncludePath /home|' \
        -e 's|^#OnAccessPrevention yes|OnAccessPrevention yes|' \
        -e 's|^#OnAccessExtraScanning yes|OnAccessExtraScanning yes|' \
        -e 's|^#OnAccessMaxFileSize 10M|OnAccessMaxFileSize 50M|' \
        /etc/clamav/clamd.conf
fi
mkdir -p /var/lib/infinityos/security/onaccess-quarantine /var/log/clamav
chmod 0700 /var/lib/infinityos/security/onaccess-quarantine
mkdir -p /etc/systemd/system/clamav-clamonacc.service.d
cat > /etc/systemd/system/clamav-clamonacc.service.d/99-infinityos.conf <<'EOF'
[Service]
ExecStart=
ExecStart=/usr/sbin/clamonacc -F --log=/var/log/clamav/clamonacc.log --move=/var/lib/infinityos/security/onaccess-quarantine
EOF
chmod 0644 /etc/systemd/system/clamav-clamonacc.service.d/99-infinityos.conf

# USBGuard stays disabled until the user explicitly creates an allowlist in
# the Security Center; starting it without a policy could block input devices.
mkdir -p /etc/usbguard
chmod 0700 /etc/usbguard
# ClamAV on-access is opt-in too: the app starts clamd/clamonacc explicitly.
for _unit in usbguard.service clamav-daemon.service clamav-daemon.socket \
             clamav-clamonacc.service clamav-freshclam.service; do
    systemctl disable "$_unit" >/dev/null 2>&1 || true
    rm -f "/etc/systemd/system/multi-user.target.wants/$_unit" \
          "/etc/systemd/system/sockets.target.wants/$_unit" 2>/dev/null || true
done

chmod +x /usr/local/bin/infinityos-postinstall.sh
# airootfs собирается с Windows-тома, где нет бита +x
for f in /usr/local/bin/*; do
    [ -f "$f" ] && chmod 0755 "$f"
done

# airootfs приезжает с Windows-тома с правами 0777. Мировые права записи на
# системные каталоги — дыра и причина отказов pacman/sshd/sudo. Снимаем
# только у верхних каталогов: рекурсия задела бы hermes/venv и чужие файлы.
chmod go-w /etc /usr/local /usr/lib/infinityos /usr/share/infinityos 2>/dev/null || true
# Polkit-правило live-питания: systemd 262 требует авторизацию для
# systemctl poweroff/reboot/suspend, а polkit-агента в live нет.
chmod 0755 /etc/polkit-1 /etc/polkit-1/rules.d 2>/dev/null || true
chmod 0644 /etc/polkit-1/rules.d/49-infinityos-power.rules 2>/dev/null || true

# airootfs приезжает с Windows-тома с правами 0777, а sudo игнорирует sudoers
# с групповым/мировым доступом: без этого live-пользователь не в sudoers
for f in /etc/sudoers.d/*; do
    [ -e "$f" ] || continue
    chown root:root "$f"
    chmod 0440 "$f"
done
chown root:root /etc/sudoers.d
chmod 0755 /etc/sudoers.d
visudo -c > /dev/null

# Конфиг Hyprland (hyprland.lua) сам определяет live-сессию и подключает установщик,
# поэтому здесь его не правим.

# Live ISO: no systemd-firstboot prompt. The installer asks for the real
# timezone later; the live session starts in UTC.
ln -sf /usr/share/zoneinfo/UTC /etc/localtime
printf 'UTC\n' > /etc/timezone

locale-gen

systemctl enable NetworkManager.service
systemctl enable ModemManager.service 2>/dev/null || true

# A2: база знаний. Qdrant — локальный сервис (127.0.0.1:6333), модель
# эмбеддингов лежит в /usr/share/infinityos/models. Если пакета нет,
# образ всё равно собирается: Knowledge просто честно скажет «недоступно».
if [ -x /usr/bin/qdrant ]; then
    # Qdrant стартует лениво при первом запросе к базе знаний и
    # останавливается после простоя. Не включаем его в multi-user.target.
    systemctl disable qdrant.service 2>/dev/null || true
    rm -f /etc/systemd/system/multi-user.target.wants/qdrant.service
    # Пакет создаёт /var/lib/qdrant/* от root, а сервис работает под User=qdrant.
    # Без этого Qdrant падает на «permission denied» при первом запуске.
    systemd-sysusers /usr/lib/sysusers.d/qdrant.conf 2>/dev/null || true
    if id qdrant >/dev/null 2>&1; then
        mkdir -p /var/lib/qdrant/storage /var/lib/qdrant/snapshots
        chown -R qdrant:qdrant /var/lib/qdrant
        chmod 0750 /var/lib/qdrant /var/lib/qdrant/storage /var/lib/qdrant/snapshots
    else
        echo "WARN: пользователь qdrant не создан" >&2
    fi
    echo "qdrant: lazy start on first knowledge request"
else
    echo "WARN: /usr/bin/qdrant отсутствует — база знаний будет недоступна" >&2
fi
EMBED_MODEL=/usr/share/infinityos/models/multilingual-e5-small-q8_0.gguf
if [ -f "$EMBED_MODEL" ]; then
    echo "embed model: ok ($(stat -c%s "$EMBED_MODEL") bytes)"
else
    echo "WARN: модель эмбеддингов отсутствует ($EMBED_MODEL)" >&2
fi

# P1-2: Python-биндинги libzim для эталонного читателя ZIM (/library).
# build.sh кладёт проверенное колесо в /opt/infinityos/vendor. Ставим офлайн
# распаковкой колеса в site-packages того интерпретатора, который реально
# стоит в образе: так путь не зависит от версии Python на сборочном хосте.
if ls /opt/infinityos/vendor/libzim-*.whl >/dev/null 2>&1; then
    LIBZIM_SITE="$(python -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')"
    mkdir -p "$LIBZIM_SITE"
    python -m zipfile -e /opt/infinityos/vendor/libzim-*.whl "$LIBZIM_SITE" \
        || echo "WARN: libzim (Python) не распакован" >&2
    if python -c 'from libzim.reader import Archive' 2>/dev/null; then
        echo "libzim: ok ($LIBZIM_SITE)"
    else
        echo "WARN: libzim (Python) не импортируется" >&2
    fi
    # Само колесо в ISO не нужно: оно уже распаковано в site-packages.
    rm -rf /opt/infinityos/vendor
fi

# Hermes: venv кладёт build.sh (кэш из WORK_DIR/cache). Проверяем, что он
# собран под тот же Python, что в образе: иначе агент молча не стартует.
if [ -x /opt/infinityos/hermes-venv/bin/python ]; then
    if /opt/infinityos/hermes-venv/bin/python -c 'import openai, fastapi' 2>/dev/null; then
        echo "hermes venv: ok"
    else
        echo "WARN: hermes venv не импортирует зависимости" >&2
    fi
else
    echo "WARN: hermes venv отсутствует (/opt/infinityos/hermes-venv)" >&2
fi

# Тема курсоров InfinityOS: минималистичные стрелки растяжения окна.
# Генерируется до slim-шага (Pillow ещё на месте), файлы остаются в
# /usr/share/icons/InfinityOS. Остальные курсоры наследуются от Adwaita.
if [ -f /usr/lib/infinityos/mkcursors.py ]; then
    if python3 /usr/lib/infinityos/mkcursors.py \
            --all /usr/share/icons; then
        echo "cursors: 20 themes ok"
    else
        echo "WARN: темы курсоров не собраны" >&2
    fi
fi

# Hyprland is not part of InfinityOS, so the hyprbars plugin is not built.
# ShojiWM draws its own window frames; drop the leftover build sources.
rm -rf /usr/src/infinityos

# Live-система не должна видеть репозиторий сборки: каталога /repo в ISO нет,
# поэтому pacman -Sy в live-режиме ругается на недоступный file:///repo.
# Установленная система чистит его в infinityos-postinstall.sh.
sed -i '/^\[infinityos-local\]/,/^$/d' /etc/pacman.conf

# MIME/desktop-кэши: без них файловый менеджер и «Открыть с помощью»
# не видят типы из пакетов, установленных в образ.
command -v update-mime-database >/dev/null 2>&1 \
    && update-mime-database /usr/share/mime >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null 2>&1 \
    && update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
# Пигмент и другие добавленные в образ иконки должны попасть в кэш hicolor.
command -v gtk-update-icon-cache >/dev/null 2>&1 \
    && gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true

# locale-gen уже отработал -> можно выкидывать doc/man/locales/заголовки
if [ "${INFINITY_SLIM:-1}" = "1" ]; then
    bash /root/slim-airootfs.sh
fi

# Source maps are development artifacts.  The engine shells and app modules
# ship them for DevTools, and Luckysheet ships two; nothing reads them at
# runtime.  Keep the kernel's System.map: it is needed to decode an oops.
find /usr/libexec/domicile/shells /usr/libexec/domicile/app-modules \
    -type f -name '*.js.map' -delete 2>/dev/null || true
find /usr/share/infinityos/shell/static -type f -name '*.map' -delete \
    2>/dev/null || true

# Domicile-only: packages may restore legacy session/compositor files after
# the profile cleanup. Remove every old session, compositor, portal and user
# config so no ShojiWM/Hyprland dependency survives in the ISO.
rm -rf /usr/lib/shojiwm 2>/dev/null || true
rm -f /usr/bin/infinity-install-shojiwm /usr/bin/shoji_wm /usr/bin/infinity-greeter 2>/dev/null || true
rm -f /usr/local/bin/infinity-shell 2>/dev/null || true
rm -f /usr/lib/infinityos/shell/ui.py \
      /usr/lib/infinityos/shell/gtkcompat.py \
      /usr/lib/infinityos/shell/wm.py \
      /usr/lib/infinityos/shell/shojiwm_ipc.py \
      /usr/lib/infinityos/shell/shojiwm_settings.py 2>/dev/null || true
rm -f /usr/local/bin/infinityos-session \
      /usr/local/bin/infinityos-session-shojiwm \
      /usr/local/bin/infinityos-session-start \
      /usr/local/bin/infinityos-waybar-workspaces \
      /usr/local/bin/infinityos-idle-shojiwm 2>/dev/null || true
rm -f /usr/lib/infinityos/wait-hyprland 2>/dev/null || true
rm -f /usr/share/wayland-sessions/infinityos-shojiwm.desktop 2>/dev/null || true
# The compositor package ships its own "Domicile" session entry. InfinityOS
# exposes one session, named InfinityOS, so SDDM never shows the engine brand.
rm -f /usr/share/wayland-sessions/domicile.desktop 2>/dev/null || true
rm -f /usr/share/xdg-desktop-portal/hyprland-portals.conf \
      /usr/share/xdg-desktop-portal/shojiwm-portals.conf 2>/dev/null || true
rm -f /etc/pam.d/hyprlock 2>/dev/null || true
rm -f /usr/share/xdg-desktop-portal/portals/infinityos.portal \
      /usr/share/xdg-desktop-portal/hyprland-portals.conf \
      /usr/share/xdg-desktop-portal/shojiwm-portals.conf 2>/dev/null || true
if [ -f /usr/share/xdg-desktop-portal/portals/domicile.portal ]; then
    sed -i 's/^UseIn=.*/UseIn=domicile;InfinityOS;Domicile;/' \
        /usr/share/xdg-desktop-portal/portals/domicile.portal 2>/dev/null || true
fi
rm -rf /etc/skel/.config/shojiwm /etc/skel/.config/hypr \
       /etc/skel/.config/waybar /etc/skel/.config/fuzzel 2>/dev/null || true
rm -rf /home/infinity/.config/shojiwm /home/infinity/.config/hypr \
       /home/infinity/.config/waybar /home/infinity/.config/fuzzel 2>/dev/null || true
for unit in infinity-shell.service infinityos-autostart.service \
            infinityos-resume.service \
            infinityos-session.target infinityos-session-shojiwm.service \
            infinityos-shojiwm.target shojiwm-idle.service \
            shojiwm-shell.service shojiwm-waybar.service; do
    rm -f "/etc/systemd/user/$unit" "/usr/lib/systemd/user/$unit" \
          "/etc/systemd/system/$unit" "/usr/lib/systemd/system/$unit" 2>/dev/null || true
done

# Preinstall the latest GE-Proton shipped in the image, then drop the archive
# so only the extracted build reaches the SquashFS.
GE_PROTON_ARCHIVE=/usr/share/infinityos/portproton/GE-Proton11-12-x86_64.tar.gz
if [ -f "$GE_PROTON_ARCHIVE" ]; then
    mkdir -p /home/infinity/PortProton/data/dist/GE-PROTON11-12
    if tar -xzf "$GE_PROTON_ARCHIVE" \
        -C /home/infinity/PortProton/data/dist/GE-PROTON11-12 \
        --strip-components=1; then
        chmod -R a+rX /home/infinity/PortProton/data/dist/GE-PROTON11-12 2>/dev/null || true
        find /home/infinity/PortProton/data/dist/GE-PROTON11-12 -type f \
            \( -name wine -o -name wine64 -o -name wineserver \
               -o -name proton -o -name '*.sh' \) \
            -exec chmod 0755 {} + 2>/dev/null || true
    fi
    rm -f "$GE_PROTON_ARCHIVE"
fi

# PortProton: the scripts come from a tarball whose mode bits are lost on
# NTFS; restore them for the live user.
if [ -d /home/infinity/PortProton/data/scripts ]; then
    chmod 0755 /home/infinity/PortProton/data/scripts/*.sh 2>/dev/null || true
    chmod 0755 /home/infinity/PortProton/data/scripts/start.sh \
        /home/infinity/PortProton/data/scripts/setup.sh 2>/dev/null || true
fi
chown -R 1000:1000 /home/infinity/PortProton 2>/dev/null || true
chown 1000:1000 /home/infinity/.config/PortProton.conf 2>/dev/null || true

# Domicile: the package declares the group and thread limits through sysusers;
# create them before adding the live user, or the session starts without the
# limits and the compositor cannot raise its frame threads.
systemd-sysusers /usr/lib/sysusers.d/domicile.conf 2>/dev/null || true
mkdir -p /etc/security/limits.d
if [ ! -f /etc/security/limits.d/10-domicile.conf ]; then
    printf '@domicile - nice -10\n@domicile - rtprio 8\n' \
        > /etc/security/limits.d/10-domicile.conf
fi
usermod -aG domicile infinity 2>/dev/null || true
# Real hardware: logind usually grants DRM/input ACLs to the active session, but
# a live tty session can miss them. Group membership is the fallback that lets
# the compositor open the card, render node and input devices.
for _group in video render input audio; do
    if getent group "$_group" >/dev/null 2>&1; then
        usermod -aG "$_group" infinity 2>/dev/null || true
    fi
done
# NVIDIA open modules are built by DKMS at package-install time.  The
# mkarchiso chroot can skip post-install hooks, so force a build for every
# installed kernel that has headers and keep a log for the ISO verifier.
if command -v dkms >/dev/null 2>&1; then
    : >/var/log/infinityos-dkms.log
    for _kdir in /usr/lib/modules/*; do
        [ -d "$_kdir" ] || continue
        _kver=$(basename "$_kdir")
        if [ -e "/usr/lib/modules/$_kver/build" ]; then
            if dkms autoinstall -k "$_kver" >>/var/log/infinityos-dkms.log 2>&1; then
                echo "dkms: $_kver ok"
            else
                echo "WARN: dkms failed for $_kver (see /var/log/infinityos-dkms.log)" >&2
            fi
        fi
    done
    dkms status >>/var/log/infinityos-dkms.log 2>&1 || true
fi

# The initramfs built while packages were installed predates the DKMS modules.
# Rebuild it now with the infinityos-nvidia hook so nvidia-drm is up before
# Plymouth (native boot splash) and Domicile (GPU compositing from the start).
if command -v mkinitcpio >/dev/null 2>&1; then
    chmod 0755 /etc/initcpio/install/infinityos-nvidia 2>/dev/null || true
    _need_initramfs=0
    if command -v lsinitcpio >/dev/null 2>&1; then
        lsinitcpio /boot/initramfs-linux-zen.img 2>/dev/null | grep -qE 'nvidia(_drm|_modeset|_uvm)?\.ko' || _need_initramfs=1
    else
        _need_initramfs=1
    fi
    if [ "$_need_initramfs" = "1" ]; then
        : >/var/log/infinityos-initramfs.log
        if mkinitcpio -P >>/var/log/infinityos-initramfs.log 2>&1; then
            echo "initramfs: rebuilt with NVIDIA early KMS"
        else
            echo "WARN: mkinitcpio -P failed (see /var/log/infinityos-initramfs.log)" >&2
        fi
    else
        echo "initramfs: NVIDIA early KMS already present"
    fi
fi

# ClamAV: the signature database is injected by build.sh from the verified
# mirror cache.  Keep the clamav user/group ownership expected by freshclam.
if [ -d /var/lib/clamav ]; then
    chown -R 64:64 /var/lib/clamav 2>/dev/null || true
    chmod 0644 /var/lib/clamav/*.cvd /var/lib/clamav/*.cld 2>/dev/null || true
    if [ -f /var/lib/clamav/main.cvd ] && command -v sigtool >/dev/null 2>&1; then
        if sigtool --info /var/lib/clamav/main.cvd 2>/dev/null | grep -q 'Verification OK'; then
            echo "clamav db: main.cvd verified"
        else
            echo "WARN: clamav main.cvd verification failed" >&2
        fi
    fi
fi

chmod 0755 /usr/local/bin/infinity-domicile-session 2>/dev/null || true
chmod 0644 /usr/share/infinityos/domicile/shell.js /etc/infinityos/domicile.json 2>/dev/null || true
chmod 0644 /etc/pam.d/domicile 2>/dev/null || true
