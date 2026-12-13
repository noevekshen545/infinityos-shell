/**
 * Read-only file metadata for the Properties dialog.
 *
 * One `stat` call returns the symbolic mode, the octal mode, owner/group names
 * and IDs, the file kind and the name (with a `-> target` suffix for links).
 * Nothing here writes permissions: the Files app intentionally has no
 * chmod/chown UI.
 */

export type FileStatInfo = {
  /** e.g. `-rw-r--r--` */
  symbolic: string;
  /** e.g. `644` */
  octal: string;
  user: string;
  group: string;
  uid: string;
  gid: string;
  /** `regular file`, `directory`, `symbolic link`, `socket`, … */
  kind: string;
  /** The target of a symbolic link, when `%N` reported one. */
  linkTarget?: string;
  /** Symlinks, devices, sockets and FIFOs are read-only in this app. */
  special: boolean;
};

export const STAT_FORMAT = "%A|%a|%U|%G|%u|%g|%F|%N";

export const statInfoArgv = (path: string): string[] => [
  "stat",
  "-c",
  STAT_FORMAT,
  "--",
  path,
];

const decodeTarget = (value: string): string => {
  const target = value.replace(/^.* -> /, "").trim();
  return target.replace(/^'(.*)'$/s, "$1").replace(/^"(.*)"$/s, "$1");
};

export const parseStatInfo = (output: string): FileStatInfo | null => {
  const line = output.trimEnd();
  if (line === "") return null;
  const parts = line.split("|");
  if (parts.length < 8) return null;
  const [symbolic, octal, user, group, uid, gid, kind] = parts;
  const nameAndTarget = parts.slice(7).join("|");
  if (
    symbolic === undefined ||
    octal === undefined ||
    user === undefined ||
    group === undefined ||
    uid === undefined ||
    gid === undefined ||
    kind === undefined
  ) {
    return null;
  }
  const linkTarget = nameAndTarget.includes(" -> ")
    ? decodeTarget(nameAndTarget)
    : undefined;
  return {
    symbolic,
    octal,
    user,
    group,
    uid,
    gid,
    kind,
    ...(linkTarget === undefined || linkTarget === "" ? {} : { linkTarget }),
    special:
      kind === "symbolic link" ||
      kind === "socket" ||
      kind === "fifo" ||
      /special file/i.test(kind),
  };
};
