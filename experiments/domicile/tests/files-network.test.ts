import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_NETWORK_SUPPORT,
  NETWORK_PROTOCOLS,
  networkIsUnsupported,
  parseGvfsProbe,
  protocolLabel,
  supportedProtocols,
} from "../src/files-network";

test("GVfs probe requires gio and reports each protocol independently", () => {
  const support = parseGvfsProbe(
    "gio=yes\nsmb=yes\nftp=no\nsftp=yes\ndav=no\nnfs=no\n",
  );
  assert.deepEqual(supportedProtocols(support), ["smb", "sftp"]);
  assert.equal(support.nfs, false);
  assert.equal(networkIsUnsupported(support), false);
  assert.equal(protocolLabel(support), "SMB, SFTP");
});

test("missing gio disables every protocol even when daemons were reported", () => {
  const support = parseGvfsProbe(
    "gio=no\nsmb=yes\nftp=yes\nsftp=yes\ndav=yes\nnfs=yes\n",
  );
  assert.deepEqual(support, EMPTY_NETWORK_SUPPORT);
  assert.deepEqual(supportedProtocols(support), []);
  assert.equal(networkIsUnsupported(support), true);
  assert.equal(protocolLabel(support), "");
});

test("unknown and malformed probe lines are ignored", () => {
  const support = parseGvfsProbe(
    "gio=yes\nsmb=maybe\nftp=yes\nnfs=no\nnot a probe line\n",
  );
  assert.deepEqual(supportedProtocols(support), ["ftp"]);
  assert.deepEqual(NETWORK_PROTOCOLS, ["smb", "ftp", "sftp", "dav", "nfs"]);
  assert.equal(networkIsUnsupported(parseGvfsProbe("")), true);
});
