import assert from "node:assert/strict";
import { test } from "node:test";
import {
  browserBestVaultEntry,
  browserClampZoom,
  browserFileAccepted,
  browserGreeting,
  browserHost,
  browserJoinPath,
  browserNormaliseInput,
  browserParentFolder,
  browserRelativeTime,
  browserSearchUrl,
  browserVaultEntriesFor,
} from "../src/browser-model";

test("browserHost strips www and survives bad input", () => {
  assert.equal(browserHost("https://www.example.com/a"), "example.com");
  assert.equal(browserHost("http://sub.example.com:8080/"), "sub.example.com");
  assert.equal(browserHost("not a url"), "");
  assert.equal(browserHost(""), "");
});

test("address text becomes a URL or a search", () => {
  assert.equal(browserNormaliseInput("  "), "");
  assert.equal(browserNormaliseInput("example.com"), "https://example.com");
  assert.equal(browserNormaliseInput("https://example.com/x?q=1"), "https://example.com/x?q=1");
  assert.equal(browserNormaliseInput("localhost:3000"), "https://localhost:3000");
  assert.equal(browserNormaliseInput("example.com:8080/x"), "https://example.com:8080/x");
  assert.equal(browserNormaliseInput("192.168.1.1/admin"), "https://192.168.1.1/admin");
  assert.equal(browserNormaliseInput("about:blank"), "about:blank");
  assert.equal(browserNormaliseInput("mailto:me@example.com"), "mailto:me@example.com");
  assert.equal(browserNormaliseInput("zoommtg://zoom.us/join"), "https://duckduckgo.com/?q=zoommtg%3A%2F%2Fzoom.us%2Fjoin");
  assert.equal(browserNormaliseInput("foo:bar"), "https://duckduckgo.com/?q=foo%3Abar");
  assert.equal(browserNormaliseInput("//example.com/x"), "https://example.com/x");
  assert.equal(
    browserNormaliseInput("hello world"),
    "https://duckduckgo.com/?q=hello%20world",
  );
  assert.equal(browserSearchUrl(" a&b "), "https://duckduckgo.com/?q=a%26b");
});

test("relative time is localized and bucketed", () => {
  const now = Date.UTC(2026, 10, 22, 12, 0, 0);
  assert.equal(browserRelativeTime(now - 5_000, "ru", now), "сейчас");
  assert.equal(browserRelativeTime(now - 5_000, "en", now), "now");
  assert.equal(browserRelativeTime(now - 5 * 60_000, "ru", now), "5 мин");
  assert.equal(browserRelativeTime(now - 5 * 60_000, "en", now), "5 min");
  assert.equal(browserRelativeTime(now - 3 * 3_600_000, "ru", now), "3 ч");
  assert.equal(browserRelativeTime(now - 2 * 86_400_000, "en", now), "2 d");
});

test("the new tab greets the real hour", () => {
  assert.equal(browserGreeting("ru", 3), "Доброй ночи");
  assert.equal(browserGreeting("ru", 9), "Доброе утро");
  assert.equal(browserGreeting("ru", 13), "Добрый день");
  assert.equal(browserGreeting("ru", 21), "Добрый вечер");
  assert.equal(browserGreeting("en", 0), "Good night");
  assert.equal(browserGreeting("en", 12), "Good afternoon");
  assert.equal(browserGreeting("en", 23), "Good evening");
  // Out-of-range hours clamp instead of returning undefined.
  assert.equal(browserGreeting("en", 99), "Good evening");
  assert.equal(browserGreeting("en", -4), "Good night");
});

test("zoom stays inside the engine's range", () => {
  assert.equal(browserClampZoom(0.1), 0.25);
  assert.equal(browserClampZoom(9), 5);
  assert.equal(browserClampZoom(1.104), 1.1);
  assert.equal(browserClampZoom(1), 1);
});

test("folder joins and parents cannot escape the folder", () => {
  assert.equal(browserJoinPath("/home/infinity", "a.txt"), "/home/infinity/a.txt");
  assert.equal(browserJoinPath("/home/infinity/", "a.txt"), "/home/infinity/a.txt");
  assert.equal(browserJoinPath("/", "a.txt"), "/a.txt");
  assert.equal(browserJoinPath("/home", ""), "/home");
  assert.equal(browserJoinPath("/home", "../etc"), "/home");
  assert.equal(browserJoinPath("/home", "/abs/path"), "/abs/path");
  assert.equal(browserParentFolder("/home/infinity/a.txt"), "/home/infinity");
  assert.equal(browserParentFolder("/home"), "/");
  assert.equal(browserParentFolder("/"), "/");
});

test("file filters compare lowercased extensions", () => {
  assert.equal(browserFileAccepted("Photo.JPG", []), true);
  assert.equal(browserFileAccepted("Photo.JPG", ["jpg", "png"]), true);
  assert.equal(browserFileAccepted("photo.jpg", [".jpg"]), true);
  assert.equal(browserFileAccepted("photo.svg", ["jpg"]), false);
  assert.equal(browserFileAccepted("photo", ["jpg"]), false);
});

test("vault matching prefers the exact host and then its parent", () => {
  const entries = [
    { id: "1", title: "Spoof", username: "a", url: "https://notexample.com" },
    { id: "2", title: "Parent", username: "b", url: "https://example.com" },
    { id: "3", title: "Exact", username: "c", url: "login.example.com" },
    { id: "4", title: "Other", username: "d", url: "https://other.test" },
  ];
  const found = browserVaultEntriesFor(entries, "https://login.example.com/in");
  assert.deepEqual(found.map((entry) => entry.id), ["3", "2"]);
  assert.equal(browserBestVaultEntry(entries, "https://login.example.com")?.id, "3");
  assert.equal(browserBestVaultEntry(entries, "https://notexample.com")?.id, "1");
  assert.equal(browserBestVaultEntry(entries, "https://unknown.test"), undefined);
  assert.equal(browserVaultEntriesFor(entries, "").length, 0);
  assert.equal(browserVaultEntriesFor(entries, "not a url").length, 0);
});

test("a parent-domain entry does not match a longer lookalike", () => {
  const entries = [{ id: "1", title: "Example", username: "a", url: "https://example.com" }];
  assert.equal(browserVaultEntriesFor(entries, "https://example.com.evil.test").length, 0);
  assert.equal(browserVaultEntriesFor(entries, "https://myexample.com").length, 0);
});
