import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nmcliFields,
  parseWifiList,
  wifiIsConnected,
  wifiNeedsPassword,
} from "../src/network";

test("nmcliFields keeps escaped colons and backslashes", () => {
  assert.deepEqual(nmcliFields("yes:Home\\:5G:80:WPA2"), [
    "yes",
    "Home:5G",
    "80",
    "WPA2",
  ]);
  assert.deepEqual(nmcliFields("a\\\\b:c"), ["a\\b", "c"]);
});

test("parseWifiList dedupes by SSID and keeps the strongest signal", () => {
  const networks = parseWifiList(
    "yes:Home:80:WPA2\nno:Home:50:WPA2\nno:Cafe:20:--\n",
    true,
  );
  assert.equal(networks.length, 2);
  assert.equal(networks[0]?.ssid, "Home");
  assert.equal(networks[0]?.signal, 80);
  assert.equal(networks[0]?.active, true);
  assert.equal(networks[1]?.ssid, "Cafe");
  assert.equal(networks[1]?.security, "--");
});

test("wifiNeedsPassword treats open and hidden-security markers as open", () => {
  assert.equal(wifiNeedsPassword("WPA2"), true);
  assert.equal(wifiNeedsPassword("WPA2 802.1X"), true);
  assert.equal(wifiNeedsPassword("--"), false);
  assert.equal(wifiNeedsPassword(""), false);
});

test("wifiIsConnected matches the active SSID exactly", () => {
  assert.equal(wifiIsConnected("yes:Home\\:5G\nno:Cafe\n", "Home:5G"), true);
  assert.equal(wifiIsConnected("yes:Cafe\n", "Home:5G"), false);
  assert.equal(wifiIsConnected("", "Cafe"), false);
});
