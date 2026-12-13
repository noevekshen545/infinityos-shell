/**
 * GVfs capability detection for the network folder dialog.
 *
 * The shell never implements SMB/FTP/SFTP/DAV/NFS itself.  It only offers the
 * protocols for which the distribution installed the matching `gvfsd-*`
 * daemon, and opens them through `gio mount`.  Missing modules produce a
 * friendly empty state instead of a dead Connect button.
 */

export type NetworkProtocol = "smb" | "ftp" | "sftp" | "dav" | "nfs";

export type NetworkSupport = Record<NetworkProtocol, boolean>;

export const NETWORK_PROTOCOLS: readonly NetworkProtocol[] = [
  "smb",
  "ftp",
  "sftp",
  "dav",
  "nfs",
];

export const EMPTY_NETWORK_SUPPORT: NetworkSupport = {
  smb: false,
  ftp: false,
  sftp: false,
  dav: false,
  nfs: false,
};

/**
 * Constant probe: paths are fixed, `$p` comes from the loop above, and no
 * user or file name is interpolated.  `gio` itself must exist for any protocol
 * to be usable, because the app deliberately has no second network stack.
 */
export const GVFS_PROBE_SCRIPT = `
if ! command -v gio >/dev/null 2>&1; then
  printf 'gio=no\\n'
  exit 0
fi
if ! gio mount --list >/dev/null 2>&1; then
  printf 'gio=no\\n'
  exit 0
fi
printf 'gio=yes\\n'
for p in smb ftp sftp dav nfs; do
  found=no
  for d in /usr/lib/gvfs /usr/libexec/gvfs /usr/libexec /usr/lib; do
    [ -x "$d/gvfsd-$p" ] && found=yes
    for f in "$d/gvfsd-$p-"*; do
      [ -x "$f" ] && found=yes
    done
  done
  if [ "$found" = no ] && command -v "gvfsd-$p" >/dev/null 2>&1; then
    found=yes
  fi
  printf '%s=%s\\n' "$p" "$found"
done
`;

export const parseGvfsProbe = (output: string): NetworkSupport => {
  const support: NetworkSupport = { ...EMPTY_NETWORK_SUPPORT };
  const values = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = /^([a-z]+)=(yes|no)$/.exec(line.trim());
    if (match !== null) values.set(match[1] ?? "", match[2] ?? "");
  }
  if (values.get("gio") !== "yes") return support;
  for (const protocol of NETWORK_PROTOCOLS) {
    support[protocol] = values.get(protocol) === "yes";
  }
  return support;
};

export const supportedProtocols = (
  support: NetworkSupport,
): NetworkProtocol[] => NETWORK_PROTOCOLS.filter((protocol) => support[protocol]);

export const networkIsUnsupported = (support: NetworkSupport): boolean =>
  supportedProtocols(support).length === 0;

export const protocolLabel = (support: NetworkSupport): string =>
  supportedProtocols(support)
    .map((protocol) => protocol.toUpperCase())
    .join(", ");
