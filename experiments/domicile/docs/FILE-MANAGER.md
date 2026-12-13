# Files app: implemented behaviour and dependencies

This document describes the file manager in `src/files-app.ts` and the small
pure modules beside it.  It is intentionally explicit about what the app does
**not** do, especially where the WebKit window limits a desktop feature.

## Undo / Redo

- The journal is **in memory**, per Files window.  A restart or another process
  can invalidate a recorded path, so the app does not pretend an old action is
  still safe after a reload.
- Recorded actions: copy, move, rename (including batch rename), trash, extract,
  create archive, new folder and new file.
- Undo/redo is available from the toolbar buttons, the overflow menu,
  `Ctrl+Z`, `Ctrl+Shift+Z` and `Ctrl+Y`.
- With an empty stack the buttons are disabled and the shortcut is a no-op with
  a short notification; it never guesses an older action.
- Undo confirms before it **removes** data created by an operation: copied
  files, new files, extracted folders and created archives.  Move/rename undo
  is a plain inverse move; Trash undo restores the original path.
- **Permanent delete and Empty Trash are not undoable.**  There is no data to
  restore once `rm` or the Trash cleanup returns.  A permanent delete clears the
  journal so a later `Ctrl+Z` cannot silently undo an unrelated older action.
- Trash undo reads the freedesktop `.trashinfo` `Path=` field from the home
  Trash.  Files trashed on another mount are not guessed at; the app reports
  that the item could not be found instead of moving an arbitrary file.
- Redo is cleared whenever a new operation is recorded.
- A copy/move that **replaced** an existing destination is recorded in the
  operation history but not in the undo journal: the inverse cannot restore the
  overwritten contents.

## Search

- Content search is unindexed and recursive under the selected scope.
- Ripgrep is preferred (`--json`, fixed strings, case-insensitive, hidden and
  binary files skipped by default).  `--context 2` supplies nearby lines.
- GNU grep is the fallback (`-rInZ`, `--binary-files=without-match`), so paths
  containing spaces or colons survive and binaries are skipped.
- The Hidden toggle controls whether hidden entries are searched; it does not
  change the existing view setting.
- Cancel really kills the child when the host exposes
  `domicile.processes.spawn`.  On an older host the command keeps its bounded
  `timeout` and late output is discarded by the search token.
- PDF text search still requires `pdftotext` and is an explicit option.

Dependencies: `rg` preferred, `grep` fallback, optional `pdftotext`; `find` is
still used for filename search.

## Archives

- Extraction candidates: `7z`, `bsdtar`, `unzip`, `tar`, `unrar`; a GUI
  manager (`file-roller`, `ark`) is preferred for double-click when present.
- Creation candidates: `7z`/`zip` for zip, `7z` for 7z, `tar`/`bsdtar` for
  tar/tar.gz/tar.xz/tar.zst.  Every path is an individual argv element; no
  shell string is built from user names.
- Before extraction the member list is read.  Absolute paths, Windows drive
  paths, UNC paths, NUL bytes and any `..` segment are refused.  7z link
  members (`Symbolic Link`, `Hard Link`) are refused too.  The check runs
  before the destination is populated.
- Extraction and creation show a progress dialog.  Cancel kills the process
  group when `spawn` exists and removes the partial destination; otherwise the
  bounded timeout stops it and the partial result is discarded.
- Extraction goes into a newly created unique folder, never over the current
  directory.
- Known gap: non-7z listings do not expose link metadata, so the pre-flight
  link check is strongest for 7z.  The traversal check applies to every tool.

Dependencies: any one of `7z`, `bsdtar`, `unzip`, `tar`, `unrar`, `zip`;
optional `file-roller`/`ark`.

## Previews

The preview panel keeps the existing icon whenever a dependency or decode
fails.  Nothing is installed automatically.

- Images: read as a blob and shown in `<img>`.
- Text: `readText`, capped at 256 KiB.
- PDF: embedded as a blob under 20 MiB.
- Video: native `<video controls>` for files up to 160 MiB.  Larger videos use
  an `ffmpeg` still if `ffmpeg` exists; otherwise the icon plus a hint.
- Office (`doc/docx/odt/rtf/xls/xlsx/ods/ppt/pptx/odp`, …): LibreOffice
  headless conversion to PDF in a private temp directory and profile.  Requires
  `libreoffice` or `soffice`.
- RAW (`cr2/cr3/nef/arw/dng/orf/raf/rw2/pef/srw/raw`, …): feature-detected
  candidates in order: ImageMagick (`magick`, then `convert`), `ufraw-batch`,
  `dcraw`/`dcraw_emu` embedded thumbnail on stdout.  Missing tools produce a
  hint, not an error dialog.

Dependencies: optional `ffmpeg`, `libreoffice`/`soffice`, ImageMagick,
`ufraw-batch`, `dcraw`/`dcraw_emu`.

## Permissions and owner

- Properties shows the symbolic mode, octal mode, owner name and UID, group
  name and GID, file kind, and a symlink target when present.
- The dialog is read-only.  There is intentionally no chmod/chown UI.
- Symlinks, sockets, FIFOs and device nodes are reported as their real kind;
  creating or editing those special files is out of scope.

Dependency: GNU `stat` (already used by the shell).

## Network folders

- SMB, FTP, SFTP, DAV and NFS are opened only through `gio mount` and GVfs.
  The app has no custom network stack.
- At dialog open the app probes for `gio` and the matching `gvfsd-*` daemon.
  Unsupported protocols are disabled in the picker, existing entries show why
  they cannot connect, and a machine with no modules gets a friendly empty
  state instead of a dead form.
- Passwords are kept in `secret-tool` when available; otherwise the existing
  base64 profile fallback is used.  Passwords are never placed in a URI argv.

Dependencies: `gio` plus the distribution's `gvfs` and `gvfs-<protocol>`
packages; optional `secret-tool`.

## Drag and drop

- Internal drag and drop is preserved between the two panes, the sidebar, the
  desktop icon layer and folder rows.  It uses the private
  `application/x-infinity-files` / `application/x-infinity-desktop-files`
  MIME payloads.
- **External drag and drop is limited by the WebKit window.**  Dragging a file
  from another application into the compositor window is not a supported file
  transfer path in this shell; the app deliberately does not advertise or
  half-implement it.  Use Copy/Paste (`Ctrl+C` / `Ctrl+V`) or the Open With
  dialog instead.
- Dropping onto a folder asks Copy / Move / Cancel; Ctrl preselects Copy.  The
  same destination checks apply (no self-drop, no descendant drop).

## Testing

Pure helpers are covered in `tests/files-*.test.ts`; `npm test` also exercises
the menu, search panel, dual bars and history in happy-dom.  `npm run
typecheck` and `npm run build` are the other gates.
