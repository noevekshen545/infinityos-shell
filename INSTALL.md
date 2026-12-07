# Updating the shell without rebuilding the ISO

The shell is one ES module.  Domicile reads it when the session starts, so a
shell-only change is:

```sh
cd experiments/domicile
make check
sudo make install
make restart
```

`make restart` ends the current session with
`loginctl terminate-session "$XDG_SESSION_ID"`.  SDDM, or the live tty1
autologin, starts a fresh session with the installed file.  Close unsaved
windows first.

## Staging and the ISO tree

For a package or image root:

```sh
make install DESTDIR=/tmp/root
```

For the repository's archiso tree:

```sh
make install-iso
```

`install-iso` writes `../../iso/airootfs/usr/share/infinityos/domicile/shell.js`.
Build an ISO normally when the shell is ready; day-to-day shell work does not
need an ISO.

## Safety added around updates

- `make check` runs the typecheck, all tests and a production bundle.
- `ShellBackups` keeps automatic copies and also writes one before a restore,
  a widget/extension import or a full settings reset.  They live in
  `~/.config/infinityos/domicile/backups`.
- A small supervisor reloads the shell after an uncaught error, at most three
  times per five minutes.  A deterministic crash stops on the fatal card
  instead of looping.
- The production bundle is minified.  This is only a parse/startup win; it
  changes no behaviour.
