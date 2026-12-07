# InfinityOS shell updates

The shell is distributed as a signed `shell.js` bundle. The repository is only
a transport; the updater trusts the Ed25519 signature and the SHA256 in the
manifest, not the host that serves it.

## Release flow

1. Bump `version.json` (`version`, `min_engine`, `channel`).
2. Tag the commit: `git tag v1.4.1 && git push origin v1.4.1`.
3. GitHub Actions runs typecheck, tests, build, writes `manifest.json`, signs
   it with `UPDATE_SIGNING_KEY`, verifies the signature and publishes:
   - `shell.js`
   - `manifest.json`
   - `manifest.json.sig`
   - `shell.js.sha256`
4. The client fetches:
   `https://github.com/noevekshen545/infinityos-shell/releases/latest/download/manifest.json`
   and verifies `manifest.json.sig` with `/etc/infinityos/update-public.pem`.

## Manifest

```json
{
  "schema": 1,
  "channel": "stable",
  "version": "1.4.0",
  "build": "5693675",
  "published_at": "2026-12-07T15:00:00.000Z",
  "min_engine": "0.20261205.091649",
  "notes_url": "https://github.com/noevekshen545/infinityos-shell/releases/tag/v1.4.0",
  "signature_url": "https://github.com/noevekshen545/infinityos-shell/releases/download/v1.4.0/manifest.json.sig",
  "shell": {
    "url": "https://github.com/noevekshen545/infinityos-shell/releases/download/v1.4.0/shell.js",
    "sha256": "298a...",
    "size": 5693675
  }
}
```

## Client

Installed at `/usr/local/bin/infinityos-update`.

```sh
infinityos-update check            # show current/latest
infinityos-update check --json     # machine-readable
infinityos-update apply            # verify, install, keep previous
infinityos-update rollback         # restore previous shell
infinityos-update status           # current/previous paths
```

`apply` and `rollback` require root; the script re-executes through
`sudo -n` or `pkexec`.

The installed shell is written atomically to
`/usr/share/infinityos/domicile/shell.js`; the previous version is kept in
`/var/lib/infinityos/shell/previous/`. `shell.version` is written next to the
shell.

## Configuration

`/etc/infinityos/update.json`:

```json
{
  "channel": "stable",
  "manifest_urls": [
    "https://updates.example.com/stable.json",
    "https://github.com/noevekshen545/infinityos-shell/releases/latest/download/manifest.json",
    "https://sourcecraft.dev/noevekshen545/infinityos-shell/raw/main/update/stable.json"
  ],
  "public_key": "/etc/infinityos/update-public.pem",
  "shell_path": "/usr/share/infinityos/domicile/shell.js",
  "version_path": "/usr/share/infinityos/domicile/shell.version",
  "state_dir": "/var/lib/infinityos/shell",
  "require_signature": true
}
```

The updater tries `manifest_urls` in order. A mirror can be GitHub Releases,
SourceCraft, or a static host; the signature makes the transport untrusted.

## Signing key

The repository contains only the public key (`update/update-public.pem`).
The private key must never be committed. Add its PEM content as the GitHub
Actions secret `UPDATE_SIGNING_KEY`.

Local signing:

```sh
openssl pkeyutl -sign -inkey update-private.pem -rawin \
  -in dist/manifest.json -out dist/manifest.json.sig
```
