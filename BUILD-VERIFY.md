# Domicile ISO: build and verification

This note describes the final, reproducible path for the Domicile test images.
All commands run from the repository root on Windows with Git Bash and Docker
Desktop available.

## Normal ISO

The build profile lives in `E:\infinityos-build\profile-domicile-test` and is
frozen into `E:\infinityos-build\domicile-profile-test.tar` before a build.
Do not copy files into the build container or the profile after `mkarchiso`
has started; that changes the image size after xorriso reserves it.

```
Set-Content E:\infinityos-build\force-rebuild 'description'
powershell -NoProfile -ExecutionPolicy Bypass -File build/watch-iso-build.ps1
```

The watchdog repacks the profile, runs `build/build.sh`, retries on network
failures and writes `E:\infinityos-build\out-domicile-test\build-info.txt`.
The output is `infinityos-2026.11.16-x86_64.iso`.

The profile's `customize_airootfs.sh` removes legacy ShojiWM/Hyprland/Waybar
files after packages are installed, so package-provided session files cannot
reappear in the image. `infinity-shell` itself is kept as the app host for
old modules; Domicile is the only session and compositor.

## Verification

```
powershell -NoProfile -ExecutionPolicy Bypass -File build/verify-domicile-iso.ps1
```

The script mounts the newest ISO read-only in the privileged builder image and
reads the SquashFS directly with `unsquashfs`, without unpacking it to Windows.
It checks:

- the shell hash against `experiments/domicile/dist/shell.js`;
- `InfinityOS` cursor theme, `cursor.theme` and default pointer;
- the Domicile session launcher and Wayland session entry;
- that the legacy ShojiWM/session files are gone;
- that the old `infinity-shell` app host and its Python compatibility modules
  are still present (old app modules keep working), while its user service is
  gone;
- the tty1 profile starts Domicile;
- `/etc/infinityos/domicile.json` is present;
- the Rust/GTK4 `infinity-photos` binary and its desktop entry are present;
- the Rust resource-monitor daemon is installed;
- GE-Proton11-12 and the PortWINE scripts are preinstalled for PortProton;
- the ZIM rail 2.0 assets are present;
- `build-info.txt` next to the ISO records the same SHA256;
- with `-ExpectKernel normal` or `zen`, that the matching kernel modules (and
  `scx` schedulers for Zen) are present.

Use `-ShellPath` to verify an ISO against a frozen shell copy, for example:

```
... -Iso E:\path\to.iso -ShellPath E:\infinityos-build\shell-1608856.js
```

## Zen ISO

Zen must not share the normal output or work directories:

```
OUT_DIR=D:/infinityos-build/out-domicile-zen \
WORK_DIR=D:/infinityos-build-zen \
PROFILE_TAR=E:/infinityos-build/domicile-profile-test.tar \
PKGS_DIR=E:/infinityos-build/pkgs \
PACMAN_CACHE_DIR=E:/infinityos-build/pacman-cache \
CACHE_DIR=E:/infinityos-build/cache \
bash build/build-zen.sh
```

`build-zen.sh` sets `KERNEL_FLAVOR=zen`; `build.sh` swaps `linux` for
`linux-zen`, adds `scx-scheds`, and writes `infinityos-zen-2026.11.16-x86_64.iso`
with the `INFINITYOSZEN` label. Verify with `-ExpectKernel zen`.

## Hyper-V

`build/hyperv-swap-iso.ps1` swaps the VM DVD and starts the VM. It needs an
elevated PowerShell (UAC); the normal user session cannot use the Hyper-V
cmdlets. Without elevation the ISO can still be copied to the VM folder and
attached manually.

## Final image 2026-11-17 (Zen, Domicile suite)

- Zen: `infinityos-zen-2026.11.17-x86_64.iso` (5 562 376 192 bytes),
  SHA256 `fdd4393ebc66ee242291daccf8e007355aaf7ae7c04dbad4c5e302d78480ed28`;
  shell 3 725 268 bytes
  (`216F29AE3AFFE98398F635762D1C52504902505F1B2BD29C241348AB949BB842`).
- Build-info commit `da3cf73a`, 355 dirty tracked files at build time.
- `build/verify-domicile-iso.ps1 -ExpectKernel zen`: **all 30 checks passed**,
  including the Rust monitor, zram, performance services, Photos, GE-Proton,
  PortWINE and ZIM rail 2.0.
- Copy: `D:\INFINITYOS linux\infinityos-build\out-domicile-zen\infinityos-zen-2026.11.17-x86_64.iso`.
- Normal ISO is no longer built; Zen is the release image.
- Hyper-V boot/smoke test still needs an elevated PowerShell (UAC).
