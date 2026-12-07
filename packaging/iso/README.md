# ISO integration (opt-in)

The Domicile profile is a **separate build**, not the default ISO. It uses
the existing `iso/` tree as a base, adds the Domicile package repository and
the shell from this directory, and removes the ShojiWM/GTK stack that the new
desktop does not use.

Nothing here changes `iso/packages.x86_64`, `iso/profiledef.sh` or the
session files of the main branch.

## 1. Packages to add

`packages-domicile.add`:

```
domicile
xorg-xwayland
```

Domicile's Arch repository (from its install docs) must be enabled in the
build container's `pacman.conf`:

```sh
curl -fsSL -o domicile.asc https://packages.domicile-desktop.com/domicile.asc
pacman-key --add domicile.asc
pacman-key --lsign-key "$(gpg --show-keys --with-colons domicile.asc | awk -F: '/^fpr/ {print $10; exit}')"
printf '[domicile]\nServer = https://packages.domicile-desktop.com/arch/$arch\n' >> /etc/pacman.conf
```

`xorg-xwayland` is not used by Domicile itself; X11 apps run through
`xwayland-satellite`, which is a Domicile dependency. Keep `xorg-xwayland`
only if the old ISO's own scripts still need it.

## 2. Packages to drop

`packages-legacy.remove` lists the desktop stack replaced by Domicile. Do not
remove a package until `pacman -Qi <pkg> | grep 'Required By'` shows nothing
outside the legacy shell. Keep `foot`, `pipewire`, `networkmanager`,
`bluez`, `polkit`, `xdg-desktop-portal` and the graphics stack.

## 3. Profile overlay

Copy the overlay into a **copy** of `iso/` before `mkarchiso`:

```
airootfs/usr/local/bin/infinity-domicile-session
airootfs/usr/share/wayland-sessions/infinityos-domicile.desktop
airootfs/usr/share/infinityos/domicile/shell.js
airootfs/etc/infinityos/domicile.json
```

`shell.js` is the output of `npm run build` in this directory.

The session starts `/usr/bin/domicile --config /etc/infinityos/domicile.json`.
`domicile.json` names the shell by absolute path, so no user config is needed
on the live ISO. The shell's own settings live in the user profile and can be
pre-seeded through `shell_options`.

## 4. Suggested build flow

```sh
# in the experiment worktree
cd experiments/domicile
npm install
npm run build

# build a temporary profile from the pristine iso/ tree
cd ../..
cp -a iso /tmp/iso-domicile
cp experiments/domicile/packaging/iso/overlay/usr/local/bin/infinity-domicile-session \
   /tmp/iso-domicile/airootfs/usr/local/bin/
# ... copy the remaining overlay files, sed the two package lists ...
OUT_DIR=E:/infinityos-build/out-domicile \
  PROFILE_DIR=/tmp/iso-domicile \
  build/build.sh
```

`build/build.sh` currently accepts `PROFILE_TAR`, not a directory. Use a tar:

```sh
tar -C /tmp/iso-domicile -cf /tmp/iso-domicile.tar .
OUT_DIR=E:/infinityos-build/out-domicile \
  PROFILE_TAR=/tmp/iso-domicile.tar \
  build/build.sh
```

## 5. Smoke test

- QEMU/Hyper-V boots to the Domicile session (no ShojiWM/Waybar).
- Launcher opens with `Super+Space`, starts `foot`.
- The window can be moved, resized, maximized and snapped.
- `Super+Tab` overview shows the window.
- A second workspace hides the window and brings it back.
- Notifications from `notify-send` appear.
- Lock screen (`Super+L`) accepts the live user's password, or reports that
  PAM is not configured.
- Power menu reaches Domicile's own confirmation dialog.
- `domicile screenshot` does not hang (the shell refuses the picker for now).

## 6. Rollback

Delete the generated `out-domicile` directory and the temporary profile. The
main `iso/` tree and its package list were never modified.
