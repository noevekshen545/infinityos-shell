import assert from "node:assert/strict";
import { test } from "node:test";
import {
  monitorPathsForUid,
  resolveMonitorUid,
  type MonitorPaths,
} from "../src/monitor-paths";

test("monitor paths follow the real UID, not 1000", () => {
  const paths = monitorPathsForUid(1234);
  assert.deepEqual(paths.full, [
    "/run/user/1234/infinity-monitor.json",
    "/run/infinity-monitor.json",
  ]);
  assert.deepEqual(paths.panel, [
    "/run/user/1234/infinity-panel.json",
    "/run/user/1234/infinity-monitor.json",
    "/run/infinity-monitor.json",
  ]);
  assert.equal(
    ["/run/user/1000/infinity-panel.json", "/run/user/1000/infinity-monitor.json"]
      .some((path) => paths.panel.includes(path)),
    false,
  );
});

test("an unknown UID falls back to the system-wide monitor file", () => {
  const paths = monitorPathsForUid("");
  assert.deepEqual(paths, {
    panel: ["/run/infinity-monitor.json"],
    full: ["/run/infinity-monitor.json"],
  } satisfies MonitorPaths);
});

test("the UID is resolved once with id -u", async () => {
  let calls = 0;
  const uid = await resolveMonitorUid(async (argv) => {
    calls += 1;
    assert.deepEqual(argv, ["id", "-u"]);
    return "4242\n";
  });
  assert.equal(uid, "4242");
  assert.equal(calls, 1);
  assert.deepEqual(monitorPathsForUid(uid).full, [
    "/run/user/4242/infinity-monitor.json",
    "/run/infinity-monitor.json",
  ]);
});

test("a failed UID probe yields the system-wide fallback", async () => {
  const uid = await resolveMonitorUid(async () => {
    throw new Error("no id");
  });
  assert.equal(uid, "");
  assert.deepEqual(monitorPathsForUid(uid).panel, ["/run/infinity-monitor.json"]);
});
