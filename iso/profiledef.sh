#!/usr/bin/env bash
# shellcheck disable=SC2034

iso_name="infinityos"
iso_label="INFINITYOS"
iso_publisher="infinityos"
iso_application="infinityos Live/Install"
iso_version="$(date --date="@${SOURCE_DATE_EPOCH:-$(date +%s)}" +%Y.%m.%d)"
install_dir="arch"
bootmodes=('bios.syslinux'
           'uefi.grub')
pacman_conf="pacman.conf"
airootfs_image_type="squashfs"
airootfs_image_tool_options=('-comp' 'zstd' '-Xcompression-level' '22' '-b' '1M')
bootstrap_tarball_compression=('zstd' '-c' '-T0' '--auto-threads=logical' '--long' '-19')
# console=ttyS0 нужен smoke-тестам (маркеры INFINITYOS:). Без
# plymouth.ignore-serial-consoles plymouth цепляется к serial-консоли и
# plymouth --wait не завершается -> boot висит на plymouth-quit-wait (BUG-21).
# tty0 последним делает /dev/console экраном, а не портом.
# cow_spacesize is the live writable overlay (archiso's spelling: the hook
# reads `getarg cow_spacesize`).  The 256M default fills after a few browser
# caches or a first login; 4G leaves room for a real session.
# zram is the only compressed-swap layer.  zswap would cache the same pages a
# second time before writing them into zram and waste CPU/RAM.
kernel_params_x86_64="quiet splash loglevel=3 systemd.firstboot=no consoleblank=0 plymouth.ignore-serial-consoles plymouth.force-scale=1 console=ttyS0,115200 console=tty0 cow_spacesize=4G zswap.enabled=0 nvidia_drm.modeset=1 nvidia_drm.fbdev=1 nvidia_modeset.opportunistic_flip_sync=0"
kernel_params_aarch64="clk_ignore_unused pd_ignore_unused arm64.nopauth"
file_permissions=(
  ["/etc/shadow"]="0:0:400"
  ["/etc/sudoers.d/99-infinityos-live"]="0:0:440"
  ["/etc/sudoers.d/99-infinityos-splash"]="0:0:440"
  ["/root"]="0:0:750"
  ["/root/.gnupg"]="0:0:700"
  ["/usr/local/bin/livecd-sound"]="0:0:755"
  ["/usr/local/bin/infinityos-postinstall.sh"]="0:0:755"
  ["/usr/local/bin/infinity-open"]="0:0:755"
  ["/usr/local/bin/infinityos-theme-sync"]="0:0:755"
  ["/usr/local/bin/infinityos-splash"]="0:0:755"
  ["/usr/local/bin/infinityos-display-guard"]="0:0:755"
  ["/usr/local/bin/infinity-keyctl"]="0:0:755"
  ["/usr/local/bin/dkms-make"]="0:0:755"
  ["/usr/local/bin/dkms-llvm-patch"]="0:0:755"
  ["/usr/local/bin/infinityos-launch-installer"]="0:0:755"
  ["/usr/local/bin/infinityos-open-windows"]="0:0:755"
  ["/usr/local/bin/infinityos-diagnostics"]="0:0:755"
  ["/usr/local/bin/fractique"]="0:0:755"
  ["/usr/local/bin/fractique-server"]="0:0:755"
)
