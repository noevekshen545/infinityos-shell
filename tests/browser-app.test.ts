import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

type FakeBrowserWindow = {
  id: string;
  url: string;
  title: string;
  isPrivate: boolean;
  favicon?: string;
};

/**
 * A DOM smoke test for the shell's browser chrome. It does not emulate the
 * engine's page rendering; it checks that the app builds, adopts browser
 * windows, navigates a new tab and closes the host without throwing.
 */
test("the browser app builds, adopts tabs and closes cleanly", async () => {
  const window = new Window({ url: "https://infinityos.local/" });
  // The app arms a ten-second fallback when opening a tab. Run it at once so
  // the test process does not linger; the fake engine emits its change
  // synchronously, so the fallback has nothing left to clear.
  const realSetTimeout = window.setTimeout.bind(window);
  (window as unknown as { setTimeout: (fn: () => void, ms?: number) => number }).setTimeout = (
    fn,
    ms,
  ) => {
    if (ms === 10_000) {
      queueMicrotask(fn);
      return 0;
    }
    return realSetTimeout(fn, ms);
  };
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }

  const { BrowserApp } = await import("../src/browser-app");

  let windows: FakeBrowserWindow[] = [
    { id: "1", url: "https://example.com/", title: "Example", isPrivate: false },
    { id: "2", url: "https://infinityos.local/docs", title: "Docs", isPrivate: false },
  ];
  let nextId = 3;
  const listeners = new Set<() => void>();
  const opened: string[] = [];
  const closed: string[] = [];
  const pinned: string[] = [];
  const enabledExtensions: string[] = [];
  const profiles = [
    {
      id: "default",
      name: "Personal",
      color: "#7aa2ff",
      isPrivate: false,
      isDefault: true,
      isDefaultPrivate: false,
    },
    {
      id: "work",
      name: "Work",
      color: "#f0a35e",
      isPrivate: false,
      isDefault: false,
      isDefaultPrivate: false,
    },
  ];
  const browser = {
    get windows() {
      return windows;
    },
    get profiles() {
      return profiles;
    },
    pin(site: string, profile: string) {
      pinned.push(`${site}:${profile}`);
      return Promise.resolve();
    },
    setExtensionEnabled(profile: string, id: string, enabled: boolean) {
      enabledExtensions.push(`${profile}:${id}:${enabled}`);
      return Promise.resolve();
    },
    open(url: string) {
      opened.push(url);
      windows = [
        ...windows,
        { id: String(nextId++), url, title: url, isPrivate: false },
      ];
      for (const notify of listeners) notify();
    },
    openPrivate(url: string) {
      opened.push(`private:${url}`);
      windows = [
        ...windows,
        { id: String(nextId++), url, title: url, isPrivate: true },
      ];
      for (const notify of listeners) notify();
    },
    close(id: string) {
      closed.push(id);
      windows = windows.filter((item) => item.id !== id);
      for (const notify of listeners) notify();
    },
    on(_type: string, callback: () => void) {
      listeners.add(callback);
      return () => {
        listeners.delete(callback);
      };
    },
  };
  const shellWindows = new Map<string, unknown>();
  let activeCalls: boolean[] = [];
  const wm = {
    windows: shellWindows,
    openShellWindow(options: { key: string; content: HTMLElement }) {
      shellWindows.set(options.key, { content: options.content });
    },
    toggleMaximize() {},
    focus() {},
    setBrowserAppActive(active: boolean) {
      activeCalls.push(active);
    },
  };
  const notices: string[] = [];
  const installedExtensions: {
    id: string;
    name: string;
    icon: string;
    enabled: boolean;
    fromConfig: boolean;
    sites: string[];
  }[] = [];
  let promptValue: string | null = null;
  let runOutput = "";
  const app = new BrowserApp({
    domicile: {
      browser,
      files: {},
      extensions: {
        get installed() {
          return installedExtensions;
        },
        list: [],
        activate() {},
        setProfile() {},
        uninstall: async () => {},
        on() {
          return () => {};
        },
      },
    } as never,
    wm: wm as never,
    settings: {} as never,
    api: {} as never,
    agent: {} as never,
    run: async (argv: string[]) => {
      if (argv[0] === "domicile" && argv[1] === "load-extension") {
        installedExtensions.push({
          id: "aeblfdkhhhdcdjpifhhbdiojplfjncoa",
          name: "My Extension",
          icon: "",
          enabled: false,
          fromConfig: false,
          sites: [],
        });
        return runOutput;
      }
      return "";
    },
    lang: () => "en",
    notify: (message: string) => notices.push(message),
    confirm: async () => true,
    prompt: async () => promptValue,
    openVault: () => {},
    openAi: () => {},
  });
  const root = (app as unknown as { root: HTMLElement }).root;

  assert.equal(root.querySelector(".browser-brand")?.textContent, "Infinity");
  assert.match(root.querySelector(".browser-newtab h1")?.textContent ?? "", /Infinity/);
  assert.ok(root.querySelectorAll(".browser-menu .browser-menu-item").length > 8);
  assert.ok(!root.textContent?.includes("\uFFFD"), "the UI must not contain replacement characters");

  app.open();
  assert.equal(activeCalls[0], true);
  assert.ok(shellWindows.has("shell:browser"));
  assert.equal(root.querySelectorAll(".browser-tab").length, 2);
  assert.equal(root.querySelectorAll("webview.browser-view").length, 2);
  assert.equal(root.querySelector(".browser-tab.active b")?.textContent, "Example");
  assert.equal((root.querySelector(".browser-address") as HTMLInputElement).value, "https://example.com/");

  // The layout toggle moves the single toolbar into the sidebar and remembers
  // the choice; classic stays the shipped default.
  assert.equal(root.dataset.layout, "classic");
  assert.equal(
    root.querySelector(".browser-toolbar")?.parentElement?.classList.contains("browser-main"),
    true,
  );
  (root.querySelector(".browser-layout-toggle") as HTMLButtonElement).click();
  assert.equal(root.dataset.layout, "sidebar");
  assert.equal(
    root.querySelector(".browser-toolbar")?.parentElement?.classList.contains("browser-sidebar"),
    true,
  );
  assert.equal(window.localStorage.getItem("infinityos.browser.layout"), "sidebar");
  (root.querySelector(".browser-layout-toggle") as HTMLButtonElement).click();
  assert.equal(root.dataset.layout, "classic");
  assert.equal(
    root.querySelector(".browser-toolbar")?.parentElement?.classList.contains("browser-main"),
    true,
  );
  assert.equal(window.localStorage.getItem("infinityos.browser.layout"), "classic");

  // The profile menu lists the engine's profiles, and a site can be pinned to
  // one. The extensions panel still degrades to its empty state without the
  // extensions API.
  (root.querySelector(".browser-profile-button") as HTMLButtonElement).click();
  assert.ok(root.querySelector(".browser-profile-popover"));
  assert.match(root.querySelector(".browser-profile-popover")?.textContent ?? "", /Personal/);
  assert.match(root.querySelector(".browser-profile-popover")?.textContent ?? "", /Work/);
  (root.querySelector(".browser-profile-popover .browser-shield-scope-button") as HTMLButtonElement).click();
  assert.deepEqual(pinned, ["example.com:default"]);
  assert.equal(root.querySelector(".browser-profile-popover"), null);
  (root.querySelectorAll(".browser-tool-link")[5] as HTMLButtonElement).click();
  assert.ok(root.textContent?.includes("Extensions"));
  (root.querySelectorAll(".browser-tool-link")[0] as HTMLButtonElement).click();

  // The shield reads the page's privacy state and writes it back.
  const shieldCalls: string[] = [];
  const shieldView = root.querySelectorAll<HTMLElement>("webview.browser-view")[0] as HTMLElement & {
    privacySite: string;
    blockAdsAndTrackers: string;
    blockedCount: number;
    privacyProtections: () => Record<string, string>;
    setBlockAdsAndTrackers: (mode: string, scope: string) => void;
    setPrivacyProtection: (name: string, on: boolean, scope: string) => void;
  };
  Object.assign(shieldView, {
    privacySite: "example.com",
    blockAdsAndTrackers: "standard",
    blockedCount: 4,
    privacyProtections: () => ({
      hideDeviceDetails: "on",
      removeTrackingFromLinks: "off",
      hideCookieBanners: "on",
    }),
    setBlockAdsAndTrackers: (mode: string, scope: string) => {
      shieldCalls.push(`mode:${mode}:${scope}`);
    },
    setPrivacyProtection: (name: string, on: boolean, scope: string) => {
      shieldCalls.push(`protection:${name}:${on}:${scope}`);
    },
  });
  (root.querySelector(".browser-shield-button") as HTMLButtonElement).click();
  assert.ok(root.querySelector(".browser-shield-popover"));
  assert.match(root.querySelector(".browser-shield-popover")?.textContent ?? "", /Blocked requests: 4/);
  const strict = [...root.querySelectorAll(".browser-shield-mode")].find(
    (button) => button.textContent === "Strict",
  ) as HTMLButtonElement;
  strict.click();
  assert.deepEqual(shieldCalls, ["mode:strict:site"]);
  const cookieRow = [...root.querySelectorAll(".browser-shield-row")].find(
    (row) => row.textContent?.includes("cookie"),
  ) as HTMLElement;
  (cookieRow.querySelector(".switch") as HTMLButtonElement).click();
  assert.deepEqual(shieldCalls.at(-1), "protection:hideCookieBanners:false:site");
  (root.querySelector(".browser-shield-backdrop") as HTMLElement).click();
  assert.equal(root.querySelector(".browser-shield-popover"), null);

  // Loading an unpacked extension parses the engine's extension id, turns it
  // on in the active profile and lists it in the panel.
  (root.querySelectorAll(".browser-tool-link")[5] as HTMLButtonElement).click();
  promptValue = "/home/infinity/extensions/my-extension";
  runOutput = "Loaded aeblfdkhhhdcdjpifhhbdiojplfjncoa";
  const loadUnpacked = [
    ...root.querySelectorAll<HTMLButtonElement>(".browser-extension-install button"),
  ].find((button) => button.textContent === "Load unpacked");
  assert.ok(loadUnpacked);
  loadUnpacked.click();
  await new Promise((resolve) => realSetTimeout(resolve, 0));
  assert.deepEqual(enabledExtensions, ["default:aeblfdkhhhdcdjpifhhbdiojplfjncoa:true"]);
  assert.match(root.querySelector(".browser-panel-body")?.textContent ?? "", /My Extension/);
  (root.querySelectorAll(".browser-tool-link")[0] as HTMLButtonElement).click();

  // A page commit updates the address and the tab title.
  const first = root.querySelectorAll<HTMLElement & { url: string; title: string }>("webview.browser-view")[0];
  assert.ok(first);
  first.url = "https://example.com/next";
  first.title = "Next page";
  first.dispatchEvent(new window.Event("domicile-page-change"));
  assert.equal((root.querySelector(".browser-address") as HTMLInputElement).value, "https://example.com/next");
  assert.equal(root.querySelector(".browser-tab.active b")?.textContent, "Next page");

  // The engine draws no error page; the browser app draws one.
  let reloads = 0;
  (first as unknown as { reload: () => void }).reload = () => {
    reloads += 1;
  };
  Object.assign(first, {
    pageFailure: "network",
    pageFailureUrl: "https://example.com/next",
    pageFailureError: "ERR_NAME_NOT_RESOLVED",
    pageFailureCanProceed: false,
  });
  first.dispatchEvent(new window.Event("domicile-page-failure-change"));
  const failure = root.querySelector(".browser-failure") as HTMLElement;
  assert.equal(failure.hidden, false);
  assert.equal(failure.parentElement?.classList.contains("browser-view-host"), true);
  assert.match(failure.textContent ?? "", /ERR_NAME_NOT_RESOLVED/);
  (failure.querySelector(".browser-overlay-button.primary") as HTMLButtonElement).click();
  assert.equal(reloads, 1);
  Object.assign(first, { pageFailure: "" });
  first.dispatchEvent(new window.Event("domicile-page-failure-change"));
  assert.equal(failure.hidden, true);

  // New tab from the new-tab search opens an engine window and activates it.
  (root.querySelector(".browser-sidebar-new") as HTMLButtonElement).click();
  assert.equal((root.querySelector(".browser-newtab") as HTMLElement).hidden, false);
  const search = root.querySelector(".browser-newtab-search") as HTMLInputElement;
  search.value = "example.org";
  search.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  assert.deepEqual(opened, ["https://example.org"]);
  assert.equal(root.querySelectorAll(".browser-tab").length, 3);
  assert.equal(root.querySelector(".browser-tab.active b")?.textContent, "https://example.org");

  // The close button asks the engine to close the active tab.
  const activeClose = root.querySelector(".browser-tab.active .browser-tab-close") as HTMLButtonElement;
  activeClose.click();
  assert.equal(closed.length, 1);
  assert.equal(root.querySelectorAll(".browser-tab").length, 2);

  // Closing the host window closes every page and gives browser windows back
  // to the window manager.
  shellWindows.delete("shell:browser");
  app.hostChanged();
  assert.equal(activeCalls.at(-1), false);
  assert.equal(windows.length, 0);
  assert.equal(root.querySelector(".browser-view"), null);
  assert.ok(notices.length >= 0);
});

