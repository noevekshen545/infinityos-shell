#!/usr/bin/env bash
set -euo pipefail

# Drop the live-only package source from the installed system
sed -i '/^\[infinityos-local\]/,/^$/d' /etc/pacman.conf

# Live user leftovers
rm -f /etc/sudoers.d/99-infinityos-live
# Нельзя удалять домашний каталог пользователя, если установщик создал
# пользователя с логином infinity: /home/infinity — это уже его каталог.
# Если такого пользователя в целевой системе нет, каталог остался от live-сессии.
if ! id infinity >/dev/null 2>&1; then
    rm -rf /home/infinity
fi
rm -rf /etc/systemd/system/getty@tty1.service.d

# Live-only services
rm -f /etc/systemd/system/livecd-alsa-unmuter.service
rm -rf /etc/systemd/system/sound.target.wants
rm -rf /usr/local/share/livecd-sound
rm -f /usr/local/bin/livecd-sound

# Installer configuration does not belong on the target
rm -rf /etc/calamares
# Сам установщик и его ярлык тоже: после установки они не нужны и путают
# пользователя (Calamares без /etc/calamares не запустится).
rm -f /usr/local/bin/infinityos-launch-installer \
      /usr/share/applications/infinity-install.desktop \
      /usr/bin/infinityos-launch-installer 2>/dev/null || true
update-desktop-database /usr/share/applications 2>/dev/null || true
gtk-update-icon-cache -f -t /usr/share/icons/hicolor 2>/dev/null || true

# Infinity OS preserve helper (бэкап брендинга перед обновлениями)
chmod +x /usr/local/bin/infinityos-preserve 2>/dev/null || true
chmod 0755 /usr/bin/infinity-greeter 2>/dev/null || true
mkdir -p /var/lib/infinityos/preserve 2>/dev/null || true
# Хук активируем только на установленной системе. В самом ISO он лежит
# не в /etc/pacman.d/hooks: иначе pacstrap в пустой корень пытается его
# выполнить до установки bash и сборка образа прерывается.
install -Dm644 /usr/share/infinityos/preserve/99-infinityos-preserve.hook \
    /etc/pacman.d/hooks/99-infinityos-preserve.hook 2>/dev/null || true

systemctl enable NetworkManager.service
systemctl enable ModemManager.service 2>/dev/null || true
systemctl enable bluetooth.service 2>/dev/null || true
systemctl enable cups.socket 2>/dev/null || true
systemctl enable avahi-daemon.service 2>/dev/null || true
# Qdrant is started on demand by the knowledge backend, not at boot.
systemctl disable qdrant.service 2>/dev/null || true
rm -f /etc/systemd/system/multi-user.target.wants/qdrant.service
systemctl enable sddm.service
systemctl set-default graphical.target
systemctl disable getty@tty1.service 2>/dev/null || true

# Keep the keyring in sync with the database
pacman-key --populate archlinux 2>/dev/null || true

# Загрузка. archiso переносит ядро и initramfs в /arch/boot/x86_64 и очищает /boot
# внутри airootfs (_cleanup_pacstrap_dir), а офлайн-установка через unpackfs пакет
# linux заново не ставит — поэтому initcpiocfg/initcpio из последовательности
# Calamares убраны и весь бут собирается здесь. Ядра берутся из
# /usr/lib/modules/<kver>/vmlinuz: они приехали вместе с airootfs, размер образа
# не растёт. В образе три ядра (linux, linux-lts, linux-zen), поэтому копируем
# каждое под именем из его pkgbase. Иначе mkinitcpio -P и grub-mkconfig видят
# только один vmlinuz-linux, и в меню загрузки остаётся один пункт.
kdirs=()
for d in /usr/lib/modules/*/; do
    [ -f "${d}vmlinuz" ] || continue
    kdirs+=("$d")
done
[ "${#kdirs[@]}" -gt 0 ] || { echo "нет образа ядра в /usr/lib/modules" >&2; exit 1; }

for d in "${kdirs[@]}"; do
    pkgbase="$(cat "${d}pkgbase" 2>/dev/null || true)"
    [ -n "$pkgbase" ] || pkgbase="$(basename "$d")"
    install -m 600 -D "${d}vmlinuz" "/boot/vmlinuz-${pkgbase}"
done

# то же, что делал initcpiocfg: у GRUB в initramfs должен быть udev-набор хуков
sed -i 's/^HOOKS=.*/HOOKS=(base udev autodetect microcode modconf kms plymouth keyboard keymap consolefont block encrypt lvm2 filesystems fsck)/' /etc/mkinitcpio.conf
mkinitcpio -P

# Calamares grubcfg может перезаписать /etc/default/grub, поэтому тема
# Infinity OS восстанавливается непосредственно перед генерацией конфига.
if [ -f /usr/share/grub/themes/infinityos/theme.txt ]; then
    touch /etc/default/grub
    set_grub_key() {
        local key="$1" value="$2"
        if grep -q "^${key}=" /etc/default/grub; then
            sed -i "s|^${key}=.*|${key}=${value}|" /etc/default/grub
        else
            printf '%s=%s\n' "$key" "$value" >> /etc/default/grub
        fi
    }
    set_grub_key GRUB_THEME '"/usr/share/grub/themes/infinityos/theme.txt"'
    set_grub_key GRUB_BACKGROUND '"/usr/share/grub/themes/infinityos/background.png"'
    set_grub_key GRUB_DISTRIBUTOR '"Infinity OS"'
    set_grub_key GRUB_TIMEOUT_STYLE "menu"
    set_grub_key GRUB_GFXMODE "1920x1080,1366x768,auto"
    # zram is the only compressed-swap layer; zswap would compress zram pages
    # a second time.  Keep the parameter on installed systems as well.
    set_grub_key GRUB_CMDLINE_LINUX_DEFAULT '"quiet splash loglevel=3 zswap.enabled=0"'
fi

# menuentry существуют только после появления /boot/vmlinuz-linux, поэтому cfg
# перегенерируется уже здесь (bootloader модуль пишет её с пустым /boot)
if [ -d /boot/grub ]; then
    grub-mkconfig -o /boot/grub/grub.cfg
fi
