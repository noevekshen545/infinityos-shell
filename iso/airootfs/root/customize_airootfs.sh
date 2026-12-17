#!/usr/bin/env bash
set -euo pipefail

# BUG-23: tty РІ СЃРїРёСЃРєРµ РіСЂСѓРїРї вЂ” С‡С‚РѕР±С‹ infinityos-session РјРѕРі РїРёСЃР°С‚СЊ РјР°СЂРєРµСЂС‹
# INFINITYOS: РІ /dev/ttyS0 (СѓСЃС‚СЂРѕР№СЃС‚РІРѕ root:tty 0660). Р‘РµР· СЌС‚РѕРіРѕ СѓСЃР»РѕРІРёСЏ
# `[ -w /dev/ttyS0 ]` РІСЃРµРіРґР° false Рё serial-РґРёР°РіРЅРѕСЃС‚РёРєР° РІ live-СЃРµР°РЅСЃРµ РјРѕР»С‡РёС‚.
#
# DRM/GPU: Domicile opens /dev/dri/card* and renderD* directly on real
# hardware.  The groups must exist before useradd, and the live user must be
# in them: without video/render the engine cannot become DRM master and falls
# back with "the engine is taking the drm platform" / a blank screen.
for _group in tty video render input audio power network storage optical rfkill kvm; do
    getent group "$_group" >/dev/null 2>&1 || groupadd -r "$_group"
done
useradd -m -u 1000 -G wheel,tty,video,render,input,audio,power,network,storage,optical,rfkill,kvm -s /bin/bash infinity

# Git/Windows checkouts can add a UTF-8 BOM or CRLF to launcher scripts. A BOM
# before #! makes exec fail with a confusing "/bin/sh: No such file" error, and
# CRLF breaks the shebang too. Normalise the session entry points at build time.
for _script in \
    /usr/local/bin/infinity-domicile-session \
    /usr/local/bin/infinityos-domicile-autostart \
    /usr/local/bin/infinityos-session \
    /usr/local/bin/infinityos-gpu-profile \
    /usr/local/bin/infinityos-gpu-report \
    /usr/local/bin/infinityos-gpu-watchdog \
    /usr/local/bin/infinityos-display-guard \
    /etc/skel/.bash_profile /etc/skel/.zprofile \
    /home/infinity/.bash_profile /home/infinity/.zprofile; do
    [ -f "$_script" ] || continue
    sed -i -e '1s/^\xEF\xBB\xBF//' -e 's/\r$//' "$_script" 2>/dev/null || true
done
# Bluetooth: СЃРµСЂРІРёСЃ РґРѕР»Р¶РµРЅ Р±С‹С‚СЊ РІРєР»СЋС‡С‘РЅ РІ live-СЃРµСЃСЃРёРё (РёРЅР°С‡Рµ РјРѕРґСѓР»СЊ РІ РѕР±РѕР»РѕС‡РєРµ
# РїРѕРєР°Р·С‹РІР°РµС‚ В«РЅРµРґРѕСЃС‚СѓРїРЅРѕВ», С…РѕС‚СЏ Р°РґР°РїС‚РµСЂ РµСЃС‚СЊ). systemctl РІ chroot РјРѕР¶РµС‚ РЅРµ
# СЃСЂР°Р±РѕС‚Р°С‚СЊ вЂ” РґСѓР±Р»РёСЂСѓРµРј СЃРёРјР»РёРЅРєРѕРј.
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
for _unit in fstrim.timer systemd-oomd.service ananicy-cpp.service power-profiles-daemon.service thermald.service fwupd-refresh.timer apparmor.service infinityos-firewall.service cronie.service infinityos-gpu-load.service infinityos-nvidia-load.service infinityos-memory-profile.service infinityos-scheduler.service rtkit-daemon.service infinityos-display-guard.service; do
    enable_unit "$_unit"
done

# Rust-РґРµРјРѕРЅ РјРѕРЅРёС‚РѕСЂР°: user-СЋРЅРёС‚ РІРєР»СЋС‡Р°РµРј СЃРёРјР»РёРЅРєРѕРј (systemctl --user РІ chroot
# РЅРµ СЂР°Р±РѕС‚Р°РµС‚). РЎР°Рј Р±РёРЅР°СЂСЊ РєРѕРјРїРёР»РёСЂСѓРµС‚СЃСЏ build.sh Рё РєР»Р°РґС‘С‚СЃСЏ РІ airootfs.
mkdir -p /etc/systemd/user/default.target.wants
ln -sf /usr/lib/systemd/user/infinity-monitor.service \
    /etc/systemd/user/default.target.wants/infinity-monitor.service 2>/dev/null || true
# Session group and login services. `infinityos-session.target` Wants portal
# settings, IME, polkit and the XEmbed bridge; Hub and the scheduled-tasks
# daemon are wanted directly by default.target.
ln -sf /usr/lib/systemd/user/infinityos-session.target \
    /etc/systemd/user/default.target.wants/infinityos-session.target 2>/dev/null || true
ln -sf /usr/lib/systemd/user/infinityhub.service \
    /etc/systemd/user/default.target.wants/infinityhub.service 2>/dev/null || true
ln -sf /usr/lib/systemd/user/infinityos-tasks.service \
    /etc/systemd/user/default.target.wants/infinityos-tasks.service 2>/dev/null || true
ln -sf /usr/lib/systemd/user/infinityos-gamemode-watch.service \
    /etc/systemd/user/default.target.wants/infinityos-gamemode-watch.service 2>/dev/null || true
# New accounts get the same links in their own config directory as a fallback
# when the compositor starts the user manager from a minimal environment.
mkdir -p /etc/skel/.config/systemd/user/default.target.wants
for _unit in infinity-monitor.service infinityos-session.target \
             infinityhub.service infinityos-tasks.service \
             infinityos-gamemode-watch.service; do
    ln -sf "/usr/lib/systemd/user/$_unit" \
        "/etc/skel/.config/systemd/user/default.target.wants/$_unit" 2>/dev/null || true
done
chmod 0755 /usr/lib/infinityos/monitor/infinity-monitor 2>/dev/null || true
chmod 0755 /usr/lib/infinityos/gamemode-watch /usr/lib/infinityos/game-run 2>/dev/null || true
ln -sf /usr/lib/infinityos/game-run /usr/local/bin/infinityos-game-run 2>/dev/null || true
chmod 0755 /usr/bin/infinity-photos 2>/dev/null || true
chmod 0755 /usr/lib/infinityos/polkit-agent /usr/lib/infinityos/xembedsniproxy \
    /usr/lib/infinityos/ime 2>/dev/null || true
# Р­РєСЃРїРµСЂРёРјРµРЅС‚Р°Р»СЊРЅС‹Р№ ISO: scx_lavd СЃС‚Р°РІРёС‚СЃСЏ С‚РѕР»СЊРєРѕ СЃ linux-zen.  The
# Optimization Center enables it on request, so it is not pulled into
# multi-user.target here; `systemctl enable` creates the symlink when the user
# turns the scheduler on.
# РўРѕР»СЊРєРѕ СЌРєСЃРїРµСЂРёРјРµРЅС‚Р°Р»СЊРЅС‹Р№ zen-РѕР±СЂР°Р·: serial-getty РґР»СЏ Р°РІС‚РѕС‚РµСЃС‚РѕРІ.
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
echo 'infinity:infinity' | chpasswd
# Live media must never expose an unlocked root console.  Calamares sets the
# installed root password later; the live root account stays locked.
passwd -l root >/dev/null 2>&1 || true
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
# airootfs СЃРѕР±РёСЂР°РµС‚СЃСЏ СЃ Windows-С‚РѕРјР°, РіРґРµ РЅРµС‚ Р±РёС‚Р° +x
for f in /usr/local/bin/*; do
    [ -f "$f" ] && chmod 0755 "$f"
done

# airootfs РїСЂРёРµР·Р¶Р°РµС‚ СЃ Windows-С‚РѕРјР° СЃ РїСЂР°РІР°РјРё 0777. РњРёСЂРѕРІС‹Рµ РїСЂР°РІР° Р·Р°РїРёСЃРё РЅР°
# СЃРёСЃС‚РµРјРЅС‹Рµ РєР°С‚Р°Р»РѕРіРё вЂ” РґС‹СЂР° Рё РїСЂРёС‡РёРЅР° РѕС‚РєР°Р·РѕРІ pacman/sshd/sudo. РЎРЅРёРјР°РµРј
# С‚РѕР»СЊРєРѕ Сѓ РІРµСЂС…РЅРёС… РєР°С‚Р°Р»РѕРіРѕРІ: СЂРµРєСѓСЂСЃРёСЏ Р·Р°РґРµР»Р° Р±С‹ hermes/venv Рё С‡СѓР¶РёРµ С„Р°Р№Р»С‹.
chmod go-w /etc /usr/local /usr/lib/infinityos /usr/share/infinityos 2>/dev/null || true
# Polkit-РїСЂР°РІРёР»Рѕ live-РїРёС‚Р°РЅРёСЏ: systemd 262 С‚СЂРµР±СѓРµС‚ Р°РІС‚РѕСЂРёР·Р°С†РёСЋ РґР»СЏ
# systemctl poweroff/reboot/suspend, Р° polkit-Р°РіРµРЅС‚Р° РІ live РЅРµС‚.
chmod 0755 /etc/polkit-1 /etc/polkit-1/rules.d 2>/dev/null || true
chmod 0644 /etc/polkit-1/rules.d/49-infinityos-power.rules 2>/dev/null || true

# airootfs РїСЂРёРµР·Р¶Р°РµС‚ СЃ Windows-С‚РѕРјР° СЃ РїСЂР°РІР°РјРё 0777, Р° sudo РёРіРЅРѕСЂРёСЂСѓРµС‚ sudoers
# СЃ РіСЂСѓРїРїРѕРІС‹Рј/РјРёСЂРѕРІС‹Рј РґРѕСЃС‚СѓРїРѕРј: Р±РµР· СЌС‚РѕРіРѕ live-РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ РЅРµ РІ sudoers
for f in /etc/sudoers.d/*; do
    [ -e "$f" ] || continue
    chown root:root "$f"
    chmod 0440 "$f"
done
chown root:root /etc/sudoers.d
chmod 0755 /etc/sudoers.d
visudo -c > /dev/null

# РљРѕРЅС„РёРі Hyprland (hyprland.lua) СЃР°Рј РѕРїСЂРµРґРµР»СЏРµС‚ live-СЃРµСЃСЃРёСЋ Рё РїРѕРґРєР»СЋС‡Р°РµС‚ СѓСЃС‚Р°РЅРѕРІС‰РёРє,
# РїРѕСЌС‚РѕРјСѓ Р·РґРµСЃСЊ РµРіРѕ РЅРµ РїСЂР°РІРёРј.

# Live ISO: no systemd-firstboot prompt. The installer asks for the real
# timezone later; the live session starts in UTC.
ln -sf /usr/share/zoneinfo/UTC /etc/localtime
printf 'UTC\n' > /etc/timezone

locale-gen

systemctl enable NetworkManager.service
systemctl enable ModemManager.service 2>/dev/null || true

# InfinityOS identity for the live image and the installed system.  The Arch
# `filesystem` package makes /etc/os-release a symlink to /usr/lib/os-release,
# so both have to be written after packages are installed.
cat > /usr/lib/os-release <<'EOF'
NAME="InfinityOS"
PRETTY_NAME="InfinityOS"
ID=infinityos
ID_LIKE=arch
BUILD_ID=rolling
VERSION_ID="2026.12.09"
ANSI_COLOR="38;2;255;122;102"
HOME_URL="https://github.com/noevekshen545/infinityos-shell"
DOCUMENTATION_URL="https://github.com/noevekshen545/infinityos-shell#readme"
SUPPORT_URL="https://github.com/noevekshen545/infinityos-shell/issues"
BUG_REPORT_URL="https://github.com/noevekshen545/infinityos-shell/issues"
PRIVACY_POLICY_URL="https://github.com/noevekshen545/infinityos-shell"
LOGO=infinityos-logo
IMAGE_ID=infinityos
IMAGE_VERSION="2026.12.09"
EOF
ln -sfn ../usr/lib/os-release /etc/os-release
echo 'InfinityOS' > /etc/issue
echo 'InfinityOS' > /etc/issue.net

# iPlay 2.0: start the shell backend and the local Proton autotune service
# with the live session.  The backend must know that native iPlay is enabled.
if id infinity >/dev/null 2>&1; then
    install -d -o infinity -g infinity \
        /home/infinity/.config/infinityos \
        /home/infinity/.config/infinityos/domicile \
        /home/infinity/.config/systemd/user/default.target.wants
    : > /home/infinity/.config/infinityos/server.autostart
    chown infinity:infinity /home/infinity/.config/infinityos/server.autostart
    if ! grep -q '^export INFINITY_IPLAY_NATIVE=' \
        /home/infinity/.config/infinityos/domicile/session.env 2>/dev/null; then
        echo 'export INFINITY_IPLAY_NATIVE=1' \
            >> /home/infinity/.config/infinityos/domicile/session.env
    fi
    chown -R infinity:infinity /home/infinity/.config/infinityos
    if [ -f /usr/lib/systemd/user/infinity-autotune.service ]; then
        ln -sf /usr/lib/systemd/user/infinity-autotune.service \
            /home/infinity/.config/systemd/user/default.target.wants/infinity-autotune.service
    fi
fi

# A2: Р±Р°Р·Р° Р·РЅР°РЅРёР№. Qdrant вЂ” Р»РѕРєР°Р»СЊРЅС‹Р№ СЃРµСЂРІРёСЃ (127.0.0.1:6333), РјРѕРґРµР»СЊ
# СЌРјР±РµРґРґРёРЅРіРѕРІ Р»РµР¶РёС‚ РІ /usr/share/infinityos/models. Р•СЃР»Рё РїР°РєРµС‚Р° РЅРµС‚,
# РѕР±СЂР°Р· РІСЃС‘ СЂР°РІРЅРѕ СЃРѕР±РёСЂР°РµС‚СЃСЏ: Knowledge РїСЂРѕСЃС‚Рѕ С‡РµСЃС‚РЅРѕ СЃРєР°Р¶РµС‚ В«РЅРµРґРѕСЃС‚СѓРїРЅРѕВ».
if [ -x /usr/bin/qdrant ]; then
    # Qdrant СЃС‚Р°СЂС‚СѓРµС‚ Р»РµРЅРёРІРѕ РїСЂРё РїРµСЂРІРѕРј Р·Р°РїСЂРѕСЃРµ Рє Р±Р°Р·Рµ Р·РЅР°РЅРёР№ Рё
    # РѕСЃС‚Р°РЅР°РІР»РёРІР°РµС‚СЃСЏ РїРѕСЃР»Рµ РїСЂРѕСЃС‚РѕСЏ. РќРµ РІРєР»СЋС‡Р°РµРј РµРіРѕ РІ multi-user.target.
    systemctl disable qdrant.service 2>/dev/null || true
    rm -f /etc/systemd/system/multi-user.target.wants/qdrant.service
    # РџР°РєРµС‚ СЃРѕР·РґР°С‘С‚ /var/lib/qdrant/* РѕС‚ root, Р° СЃРµСЂРІРёСЃ СЂР°Р±РѕС‚Р°РµС‚ РїРѕРґ User=qdrant.
    # Р‘РµР· СЌС‚РѕРіРѕ Qdrant РїР°РґР°РµС‚ РЅР° В«permission deniedВ» РїСЂРё РїРµСЂРІРѕРј Р·Р°РїСѓСЃРєРµ.
    systemd-sysusers /usr/lib/sysusers.d/qdrant.conf 2>/dev/null || true
    if id qdrant >/dev/null 2>&1; then
        mkdir -p /var/lib/qdrant/storage /var/lib/qdrant/snapshots
        chown -R qdrant:qdrant /var/lib/qdrant
        chmod 0750 /var/lib/qdrant /var/lib/qdrant/storage /var/lib/qdrant/snapshots
    else
        echo "WARN: РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ qdrant РЅРµ СЃРѕР·РґР°РЅ" >&2
    fi
    echo "qdrant: lazy start on first knowledge request"
else
    echo "WARN: /usr/bin/qdrant РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚ вЂ” Р±Р°Р·Р° Р·РЅР°РЅРёР№ Р±СѓРґРµС‚ РЅРµРґРѕСЃС‚СѓРїРЅР°" >&2
fi
EMBED_MODEL=/usr/share/infinityos/models/multilingual-e5-small-q8_0.gguf
if [ -f "$EMBED_MODEL" ]; then
    echo "embed model: ok ($(stat -c%s "$EMBED_MODEL") bytes)"
else
    echo "WARN: РјРѕРґРµР»СЊ СЌРјР±РµРґРґРёРЅРіРѕРІ РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚ ($EMBED_MODEL)" >&2
fi

# P1-2: Python-Р±РёРЅРґРёРЅРіРё libzim РґР»СЏ СЌС‚Р°Р»РѕРЅРЅРѕРіРѕ С‡РёС‚Р°С‚РµР»СЏ ZIM (/library).
# build.sh РєР»Р°РґС‘С‚ РїСЂРѕРІРµСЂРµРЅРЅРѕРµ РєРѕР»РµСЃРѕ РІ /opt/infinityos/vendor. РЎС‚Р°РІРёРј РѕС„Р»Р°Р№РЅ
# СЂР°СЃРїР°РєРѕРІРєРѕР№ РєРѕР»РµСЃР° РІ site-packages С‚РѕРіРѕ РёРЅС‚РµСЂРїСЂРµС‚Р°С‚РѕСЂР°, РєРѕС‚РѕСЂС‹Р№ СЂРµР°Р»СЊРЅРѕ
# СЃС‚РѕРёС‚ РІ РѕР±СЂР°Р·Рµ: С‚Р°Рє РїСѓС‚СЊ РЅРµ Р·Р°РІРёСЃРёС‚ РѕС‚ РІРµСЂСЃРёРё Python РЅР° СЃР±РѕСЂРѕС‡РЅРѕРј С…РѕСЃС‚Рµ.
if ls /opt/infinityos/vendor/libzim-*.whl >/dev/null 2>&1; then
    LIBZIM_SITE="$(python -c 'import sysconfig; print(sysconfig.get_paths()["purelib"])')"
    mkdir -p "$LIBZIM_SITE"
    python -m zipfile -e /opt/infinityos/vendor/libzim-*.whl "$LIBZIM_SITE" \
        || echo "WARN: libzim (Python) РЅРµ СЂР°СЃРїР°РєРѕРІР°РЅ" >&2
    if python -c 'from libzim.reader import Archive' 2>/dev/null; then
        echo "libzim: ok ($LIBZIM_SITE)"
    else
        echo "WARN: libzim (Python) РЅРµ РёРјРїРѕСЂС‚РёСЂСѓРµС‚СЃСЏ" >&2
    fi
    # РЎР°РјРѕ РєРѕР»РµСЃРѕ РІ ISO РЅРµ РЅСѓР¶РЅРѕ: РѕРЅРѕ СѓР¶Рµ СЂР°СЃРїР°РєРѕРІР°РЅРѕ РІ site-packages.
    rm -rf /opt/infinityos/vendor
fi

# Hermes: venv РєР»Р°РґС‘С‚ build.sh (РєСЌС€ РёР· WORK_DIR/cache). РџСЂРѕРІРµСЂСЏРµРј, С‡С‚Рѕ РѕРЅ
# СЃРѕР±СЂР°РЅ РїРѕРґ С‚РѕС‚ Р¶Рµ Python, С‡С‚Рѕ РІ РѕР±СЂР°Р·Рµ: РёРЅР°С‡Рµ Р°РіРµРЅС‚ РјРѕР»С‡Р° РЅРµ СЃС‚Р°СЂС‚СѓРµС‚.
if [ -x /opt/infinityos/hermes-venv/bin/python ]; then
    if /opt/infinityos/hermes-venv/bin/python -c 'import openai, fastapi' 2>/dev/null; then
        echo "hermes venv: ok"
    else
        echo "WARN: hermes venv РЅРµ РёРјРїРѕСЂС‚РёСЂСѓРµС‚ Р·Р°РІРёСЃРёРјРѕСЃС‚Рё" >&2
    fi
else
    echo "WARN: hermes venv РѕС‚СЃСѓС‚СЃС‚РІСѓРµС‚ (/opt/infinityos/hermes-venv)" >&2
fi

# РўРµРјР° РєСѓСЂСЃРѕСЂРѕРІ InfinityOS: РјРёРЅРёРјР°Р»РёСЃС‚РёС‡РЅС‹Рµ СЃС‚СЂРµР»РєРё СЂР°СЃС‚СЏР¶РµРЅРёСЏ РѕРєРЅР°.
# Р“РµРЅРµСЂРёСЂСѓРµС‚СЃСЏ РґРѕ slim-С€Р°РіР° (Pillow РµС‰С‘ РЅР° РјРµСЃС‚Рµ), С„Р°Р№Р»С‹ РѕСЃС‚Р°СЋС‚СЃСЏ РІ
# /usr/share/icons/InfinityOS. РћСЃС‚Р°Р»СЊРЅС‹Рµ РєСѓСЂСЃРѕСЂС‹ РЅР°СЃР»РµРґСѓСЋС‚СЃСЏ РѕС‚ Adwaita.
if [ -f /usr/lib/infinityos/mkcursors.py ]; then
    if python3 /usr/lib/infinityos/mkcursors.py \
            --all /usr/share/icons; then
        echo "cursors: 24 themes ok"
    else
        echo "WARN: С‚РµРјС‹ РєСѓСЂСЃРѕСЂРѕРІ РЅРµ СЃРѕР±СЂР°РЅС‹" >&2
    fi
fi

# Hyprland is not part of InfinityOS, so the hyprbars plugin is not built.
# ShojiWM draws its own window frames; drop the leftover build sources.
rm -rf /usr/src/infinityos

# Live-СЃРёСЃС‚РµРјР° РЅРµ РґРѕР»Р¶РЅР° РІРёРґРµС‚СЊ СЂРµРїРѕР·РёС‚РѕСЂРёР№ СЃР±РѕСЂРєРё: РєР°С‚Р°Р»РѕРіР° /repo РІ ISO РЅРµС‚,
# РїРѕСЌС‚РѕРјСѓ pacman -Sy РІ live-СЂРµР¶РёРјРµ СЂСѓРіР°РµС‚СЃСЏ РЅР° РЅРµРґРѕСЃС‚СѓРїРЅС‹Р№ file:///repo.
# РЈСЃС‚Р°РЅРѕРІР»РµРЅРЅР°СЏ СЃРёСЃС‚РµРјР° С‡РёСЃС‚РёС‚ РµРіРѕ РІ infinityos-postinstall.sh.
sed -i '/^\[infinityos-local\]/,/^$/d' /etc/pacman.conf

# MIME/desktop-РєСЌС€Рё: Р±РµР· РЅРёС… С„Р°Р№Р»РѕРІС‹Р№ РјРµРЅРµРґР¶РµСЂ Рё В«РћС‚РєСЂС‹С‚СЊ СЃ РїРѕРјРѕС‰СЊСЋВ»
# РЅРµ РІРёРґСЏС‚ С‚РёРїС‹ РёР· РїР°РєРµС‚РѕРІ, СѓСЃС‚Р°РЅРѕРІР»РµРЅРЅС‹С… РІ РѕР±СЂР°Р·.
command -v update-mime-database >/dev/null 2>&1 \
    && update-mime-database /usr/share/mime >/dev/null 2>&1 || true
command -v update-desktop-database >/dev/null 2>&1 \
    && update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
# РџРёРіРјРµРЅС‚ Рё РґСЂСѓРіРёРµ РґРѕР±Р°РІР»РµРЅРЅС‹Рµ РІ РѕР±СЂР°Р· РёРєРѕРЅРєРё РґРѕР»Р¶РЅС‹ РїРѕРїР°СЃС‚СЊ РІ РєСЌС€ hicolor.
command -v gtk-update-icon-cache >/dev/null 2>&1 \
    && gtk-update-icon-cache -f -t /usr/share/icons/hicolor >/dev/null 2>&1 || true

# locale-gen СѓР¶Рµ РѕС‚СЂР°Р±РѕС‚Р°Р» -> РјРѕР¶РЅРѕ РІС‹РєРёРґС‹РІР°С‚СЊ doc/man/locales/Р·Р°РіРѕР»РѕРІРєРё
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

# InfinityOS shell-only Vulkan isolation.  The wrapper asks
# infinityos-gpu-profile at runtime: NVIDIA boot/primary GPUs keep the
# no-ICD manifest that fixed the 2026-12 black screen, while AMD/Intel
# display GPUs keep their real vendor ICD (RADV/ANV) and are not forced
# onto a software fallback.  The environment is scoped to the engine process
# and its children; native applications are never touched.
if [ -x /usr/libexec/domicile/engine/chrome ] && [ ! -e /usr/libexec/domicile/engine/chrome.real ]; then
  mv /usr/libexec/domicile/engine/chrome /usr/libexec/domicile/engine/chrome.real
fi
cat >/usr/libexec/domicile/engine/chrome <<'CHROME_WRAPPER'
#!/bin/sh
# InfinityOS Chromium engine wrapper.
#
# Vulkan isolation is Chromium-only: the decision is made at runtime by
# infinityos-gpu-profile.  AMD/Intel display GPUs keep real Vulkan; NVIDIA
# boot/primary GPUs keep the no-ICD manifest validated in the 2026-12 tests.
# If the helper is missing or fails, chrome.real runs without changing the
# environment.  A stale InfinityOS manifest inherited from a parent is
# cleared on AMD/Intel; vendor ICD variables set by the user are preserved.
#
# Dry run: INFINITYOS_CHROME_WRAPPER_DRY_RUN=1 /usr/libexec/domicile/engine/chrome
set -u

ENGINE=/usr/libexec/domicile/engine/chrome.real
PROFILE=/usr/local/bin/infinityos-gpu-profile
NO_ICD_MANIFEST=/usr/share/infinityos/desktop-no-vulkan-icd.json

if [ ! -x "$ENGINE" ]; then
    printf 'chrome wrapper: missing engine: %s\n' "$ENGINE" >&2
    exit 127
fi

_gpu_env=
if [ -x "$PROFILE" ]; then
    _gpu_env=$("$PROFILE" --env 2>/dev/null) || _gpu_env=
fi

if [ -n "$_gpu_env" ]; then
    eval "$_gpu_env" 2>/dev/null || true
else
    if [ "${VK_ICD_FILENAMES:-}" = "$NO_ICD_MANIFEST" ]; then
        unset VK_ICD_FILENAMES
    fi
    if [ "${VK_DRIVER_FILES:-}" = "$NO_ICD_MANIFEST" ]; then
        unset VK_DRIVER_FILES
    fi
fi

if [ "${INFINITYOS_CHROME_WRAPPER_DRY_RUN:-0}" = "1" ]; then
    printf 'chrome wrapper dry-run: engine=%s\n' "$ENGINE"
    printf '  VK_ICD_FILENAMES=%s\n' "${VK_ICD_FILENAMES:-<unset>}"
    printf '  VK_DRIVER_FILES=%s\n' "${VK_DRIVER_FILES:-<unset>}"
    exit 0
fi

exec "$ENGINE" "$@"
CHROME_WRAPPER
chmod 0755 /usr/libexec/domicile/engine/chrome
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
            infinityos-session-shojiwm.service \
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

# The profile ships prebuilt NVIDIA open modules in updates/dkms.  Refresh
# modules.dep before mkinitcpio so the early-KMS hook can find them.
if command -v depmod >/dev/null 2>&1; then
    for _kdir in /usr/lib/modules/*; do
        [ -d "$_kdir" ] || continue
        depmod -a "$(basename "$_kdir")" 2>/dev/null || true
    done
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

# InfinityHub replaces the standalone Monitor and Store launchers.  Keep the
# backends/services, remove only the duplicate menu entries.
rm -f /usr/share/applications/infinity-monitor.desktop \
      /usr/share/applications/infinity-store.desktop

# grml-zsh-config owns /etc/skel/.zshrc and the infinity package owns
# infinity.desktop.  Install the Infinity versions after packages are in
# place; shipping them in airootfs makes pacman abort with a file conflict.
install -d -m 0755 /etc/skel /usr/share/applications
if [ -f /usr/share/infinityos/skel/zshrc ]; then
    install -m 0644 /usr/share/infinityos/skel/zshrc /etc/skel/.zshrc
fi
# The live user's home is pre-created in airootfs, so useradd/skel never ran for
# it.  Without .zshrc grml-zsh-config opens an interactive new-user wizard on
# tty1 and Domicile never starts; without .zprofile the graphical session never
# launches at all.  Copy both into the live home before the first login.
if [ -f /etc/skel/.zshrc ] && [ ! -f /home/infinity/.zshrc ]; then
    install -m 0644 /etc/skel/.zshrc /home/infinity/.zshrc
    chown infinity:infinity /home/infinity/.zshrc 2>/dev/null || true
fi
if [ -f /etc/skel/.zprofile ] && [ ! -f /home/infinity/.zprofile ]; then
    install -m 0644 /etc/skel/.zprofile /home/infinity/.zprofile
    chown infinity:infinity /home/infinity/.zprofile 2>/dev/null || true
fi
if [ -f /usr/share/infinityos/applications/infinity.desktop ]; then
    install -m 0644 /usr/share/infinityos/applications/infinity.desktop \
        /usr/share/applications/infinity.desktop
fi

# Pre-populate the pacman keyring once at build time.  The live image mounts a
# tmpfs over /etc/pacman.d/gnupg, so pacman-init.service extracts this tarball
# instead of generating keys and importing the Arch keyring on every boot.
if command -v pacman-key >/dev/null 2>&1 && command -v tar >/dev/null 2>&1; then
    _keyring_dir=$(mktemp -d)
    if GNUPGHOME="$_keyring_dir" pacman-key --init >/dev/null 2>&1 && \
       GNUPGHOME="$_keyring_dir" pacman-key --populate archlinux >/dev/null 2>&1; then
        install -d -m 0755 /usr/share/infinityos
        tar -C "$_keyring_dir" -cf /usr/share/infinityos/pacman-gnupg.tar .
        echo "pacman keyring: pre-populated for live boot"
    else
        echo "WARN: pacman keyring pre-population failed" >&2
    fi
    rm -rf "$_keyring_dir"
fi

# Stage the LUMEN companion page next to shell.js so the shell's same-origin
# domicile://shell/companion/companions.html frame resolves on every ISO build
# path (regular and build-fast).
if [ -d /usr/share/infinityos/companion ] && [ -d /usr/share/infinityos/domicile ]; then
    rm -rf /usr/share/infinityos/domicile/companion
    cp -a /usr/share/infinityos/companion /usr/share/infinityos/domicile/companion
fi

chmod 0755 /usr/local/bin/infinity-domicile-session 2>/dev/null || true
chmod 0644 /usr/share/infinityos/domicile/shell.js /etc/infinityos/domicile.json 2>/dev/null || true
chmod 0644 /etc/pam.d/domicile 2>/dev/null || true
