import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStatInfo, statInfoArgv } from "../src/files-props";

test("stat rows expose symbolic and octal modes plus owner IDs", () => {
  const info = parseStatInfo(
    "-rw-r--r--|644|infinity|users|1000|100|regular file|'/home/infinity/report.pdf'",
  );
  assert.deepEqual(info, {
    symbolic: "-rw-r--r--",
    octal: "644",
    user: "infinity",
    group: "users",
    uid: "1000",
    gid: "100",
    kind: "regular file",
    special: false,
  });
  assert.deepEqual(statInfoArgv("/home/infinity/a b.txt"), [
    "stat",
    "-c",
    "%A|%a|%U|%G|%u|%g|%F|%N",
    "--",
    "/home/infinity/a b.txt",
  ]);
});

test("symlinks keep their target and special files are marked read-only", () => {
  const link = parseStatInfo(
    "lrwxrwxrwx|777|infinity|users|1000|100|symbolic link|'/home/infinity/link' -> '/etc/passwd'",
  );
  assert.equal(link?.kind, "symbolic link");
  assert.equal(link?.linkTarget, "/etc/passwd");
  assert.equal(link?.special, true);

  const socket = parseStatInfo(
    "srwxr-xr-x|755|infinity|users|1000|100|socket|'/run/user/1000/bus'",
  );
  assert.equal(socket?.special, true);
});

test("names containing the separator do not corrupt the parsed fields", () => {
  const info = parseStatInfo(
    "drwxr-xr-x|755|infinity|users|1000|100|directory|'/home/infinity/a|b'",
  );
  assert.equal(info?.kind, "directory");
  assert.equal(info?.symbolic, "drwxr-xr-x");
  assert.equal(parseStatInfo(""), null);
  assert.equal(parseStatInfo("short|line"), null);
});
