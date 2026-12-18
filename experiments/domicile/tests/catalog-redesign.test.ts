import assert from "node:assert/strict";
import { test } from "node:test";
import { Window } from "happy-dom";

const installDom = (): Window => {
  const window = new Window({ url: "https://infinityos.local/" });
  for (const [name, value] of Object.entries({
    window,
    document: window.document,
    localStorage: window.localStorage,
    HTMLElement: window.HTMLElement,
    HTMLInputElement: window.HTMLInputElement,
    HTMLTextAreaElement: window.HTMLTextAreaElement,
    HTMLSelectElement: window.HTMLSelectElement,
    Element: window.Element,
    Node: window.Node,
    Event: window.Event,
    CustomEvent: window.CustomEvent,
    KeyboardEvent: window.KeyboardEvent,
    MouseEvent: window.MouseEvent,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    getComputedStyle: window.getComputedStyle.bind(window),
  })) {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  }
  return window;
};

const setupCenter = async (language: "ru" | "en" = "ru") => {
  const window = installDom();
  const { SettingsStore } = await import("../src/core");
  const { I18n } = await import("../src/i18n");
  const { AppCatalog } = await import("../src/apps");
  const { CustomizationCenter } = await import("../src/customization");
  const settings = new SettingsStore();
  settings.set({ language });
  const host = window.document.createElement("div");
  window.document.body.append(host);
  const notifications: string[] = [];
  const center = new CustomizationCenter({
    settings,
    i18n: new I18n(language),
    catalog: new AppCatalog({} as never, async () => ""),
    domicile: {} as never,
    host,
    onNotify: (message) => notifications.push(message),
  });
  return { window, settings, host, center, notifications };
};

test("curated catalog data is complete and locally unique", async () => {
  const {
    EXTENSION_CATALOG,
    WIDGET_CATALOG,
    CATALOG_EXTENSION_CATEGORIES,
    CATALOG_WIDGET_CATEGORIES,
    CATALOG_BADGE_LABELS,
  } = await import("../src/customization");
  assert.equal(EXTENSION_CATALOG.length, 16);
  assert.equal(WIDGET_CATALOG.length, 15);
  const extensionIds = new Set(EXTENSION_CATALOG.map((entry) => entry.id));
  assert.equal(extensionIds.size, EXTENSION_CATALOG.length);
  const widgetIds = new Set(WIDGET_CATALOG.map((entry) => entry.id));
  assert.equal(widgetIds.size, WIDGET_CATALOG.length);
  const extensionCategories = new Set(CATALOG_EXTENSION_CATEGORIES.map((item) => item.id));
  const widgetCategories = new Set(CATALOG_WIDGET_CATEGORIES.map((item) => item.id));
  for (const entry of EXTENSION_CATALOG) {
    assert.ok(entry.name.ru.length > 0 && entry.name.en.length > 0, entry.id);
    assert.ok(entry.description.ru.length > 0 && entry.description.en.length > 0, entry.id);
    assert.ok(extensionCategories.has(entry.category), `${entry.id} category`);
    assert.ok(CATALOG_BADGE_LABELS[entry.badge] !== undefined, `${entry.id} badge`);
    assert.ok(entry.permissions.length > 0, `${entry.id} permissions`);
    assert.equal(entry.shotCaptions.ru.length, 3, entry.id);
    assert.equal(entry.shotCaptions.en.length, 3, entry.id);
  }
  for (const entry of WIDGET_CATALOG) {
    assert.ok(entry.name.ru.length > 0 && entry.name.en.length > 0, entry.id);
    assert.ok(entry.description.ru.length > 0 && entry.description.en.length > 0, entry.id);
    assert.ok(widgetCategories.has(entry.category), `${entry.id} category`);
    assert.equal(entry.shotCaptions.ru.length, 3, entry.id);
    assert.equal(entry.shotCaptions.en.length, 3, entry.id);
  }
});

test("catalog extension install, toggle and removal persist in settings", async () => {
  installDom();
  const { SettingsStore } = await import("../src/core");
  const {
    EXTENSION_CATALOG,
    catalogExtensionInstallId,
    catalogExtensionInstalled,
    installCatalogExtension,
    readExtensionMeta,
    removeCatalogExtension,
    setCatalogExtensionEnabled,
  } = await import("../src/customization");
  const store = new SettingsStore();
  const entry = EXTENSION_CATALOG[0]!;
  assert.ok(entry !== undefined);
  const installId = catalogExtensionInstallId(entry.id);
  assert.equal(catalogExtensionInstalled(store, entry), false);
  installCatalogExtension(store, entry);
  assert.equal(catalogExtensionInstalled(store, entry), true);
  const installed = store.get().extensions.find((item) => item.id === installId);
  assert.ok(installed !== undefined);
  assert.equal(installed.enabled, true);
  assert.equal(readExtensionMeta()[installId]?.version, entry.version);
  setCatalogExtensionEnabled(store, entry, false);
  assert.equal(store.get().extensions.find((item) => item.id === installId)?.enabled, false);
  removeCatalogExtension(store, entry);
  assert.equal(catalogExtensionInstalled(store, entry), false);
  assert.equal(readExtensionMeta()[installId], undefined);
});

test("catalog widget install, disable, enable and uninstall keep the desktop list in sync", async () => {
  installDom();
  const { SettingsStore } = await import("../src/core");
  const {
    WIDGET_CATALOG,
    catalogWidgetEnabled,
    catalogWidgetInstalled,
    installCatalogWidget,
    setCatalogWidgetEnabled,
    uninstallCatalogWidget,
  } = await import("../src/customization");
  const store = new SettingsStore();
  const entry = WIDGET_CATALOG[0]!;
  assert.ok(entry !== undefined);
  const before = store.get().widgets.length;
  installCatalogWidget(store, entry);
  assert.equal(catalogWidgetInstalled(store, entry), true);
  assert.equal(catalogWidgetEnabled(store, entry), true);
  assert.equal(store.get().widgets.length, before + 1);
  setCatalogWidgetEnabled(store, entry, false);
  assert.equal(catalogWidgetInstalled(store, entry), true);
  assert.equal(catalogWidgetEnabled(store, entry), false);
  assert.equal(store.get().widgets.length, before);
  setCatalogWidgetEnabled(store, entry, true);
  assert.equal(catalogWidgetEnabled(store, entry), true);
  assert.equal(store.get().widgets.length, before + 1);
  uninstallCatalogWidget(store, entry);
  assert.equal(catalogWidgetInstalled(store, entry), false);
  assert.equal(catalogWidgetEnabled(store, entry), false);
  assert.equal(store.get().widgets.length, before);
});

test("extensions and widgets live in Shell Settings and catalogs return to their section", async () => {
  const { window, host, center } = await setupCenter("ru");
  center.open("desktop");
  let overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), false);

  // The old separate widgets/extensions rail items are replaced by one dashboard item.
  assert.equal(overlay.querySelector('.custom-nav-item[data-section="widgets"]'), null);
  assert.equal(overlay.querySelector('.custom-nav-item[data-section="extensions"]'), null);
  const navExpansions = overlay.querySelector<HTMLButtonElement>(
    '.custom-nav-item[data-section="expansions"]',
  );
  assert.ok(navExpansions);
  assert.match(navExpansions.textContent ?? "", /Расширения и виджеты/);
  navExpansions.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), false);
  assert.ok(overlay.querySelector(".exp-page"), "combined dashboard renders in Shell Settings");
  assert.equal(
    overlay.querySelector(".custom-nav-item.active")?.getAttribute("data-section"),
    "expansions",
  );

  // Show all opens the full catalog; back to settings returns to the new section.
  overlay.querySelector<HTMLButtonElement>(".exp-more-btn")?.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), true);
  assert.ok(overlay.querySelector(".catalog-back-settings"), "catalog exposes a back button");
  overlay.querySelector<HTMLButtonElement>(".catalog-back-settings")?.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), false);
  assert.ok(overlay.querySelector(".exp-page"));
  assert.equal(
    overlay.querySelector(".custom-nav-item.active")?.getAttribute("data-section"),
    "expansions",
  );

  // Closing from the catalog and reopening settings restores the regular section.
  overlay.querySelector<HTMLButtonElement>(".exp-more-btn")?.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.classList.contains("catalog-mode"));
  overlay.querySelector<HTMLButtonElement>(".custom-close")?.click();
  assert.equal(host.querySelector(".customization"), null);
  center.open();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), false);
  assert.equal(
    overlay.querySelector(".custom-nav-item.active")?.getAttribute("data-section"),
    "expansions",
  );

  // The open-catalog event explicitly opens the catalog; closing then reopening
  // generic settings still restores the regular section.
  window.dispatchEvent(
    new window.CustomEvent("infinityos:open-catalog", { detail: { section: "widgets" } }),
  );
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.classList.contains("catalog-mode"));
  assert.match(overlay.querySelector(".catalog-heading h1")?.textContent ?? "", /виджет/i);
  center.close();
  center.open();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.classList.contains("catalog-mode"), false);
  assert.equal(
    overlay.querySelector(".custom-nav-item.active")?.getAttribute("data-section"),
    "expansions",
  );
  center.close();
});

test("Extensions & widgets dashboard installs widgets and creates extensions from Shell Settings", async () => {
  const { host, settings, center } = await setupCenter("ru");
  center.open("expansions");
  let overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  const page = overlay.querySelector<HTMLElement>(".exp-page");
  assert.ok(page);
  assert.ok(page.querySelector(".exp-banner"));
  assert.equal(page.querySelectorAll(".exp-ext-row").length, 4);
  assert.ok(page.querySelectorAll(".exp-widget-card").length >= 6);

  const beforeWidgets = settings.get().widgets.length;
  page.querySelector<HTMLButtonElement>(".exp-widget-card:not(.exp-widget-create)")?.click();
  assert.ok(settings.get().widgets.length > beforeWidgets, "widget card installs on click");
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.querySelector(".exp-page"), "dashboard stays open after installing a widget");

  const beforeExtensions = settings.get().extensions.length;
  overlay?.querySelector<HTMLButtonElement>(".exp-primary-btn")?.click();
  assert.ok(settings.get().extensions.length > beforeExtensions, "create button adds an extension");
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.classList.contains("catalog-mode"), "new extension opens in the catalog");
  assert.ok(overlay.querySelector(".catalog-detail-view"), "new extension detail opens");
  overlay.querySelector<HTMLButtonElement>(".catalog-back-btn")?.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.querySelector(".catalog-grid"), "back returns to the catalog grid");
  overlay.querySelector<HTMLButtonElement>(".catalog-back-settings")?.click();
  overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay?.querySelector(".exp-page"), "back to settings returns to the dashboard");
  center.close();
});

test("catalog install, detail toggle and removal flow updates the UI", async () => {
  const { window, settings, host, center } = await setupCenter("ru");
  center.open("extensions");
  const overlay = host.querySelector<HTMLElement>(".customization");
  assert.ok(overlay);
  assert.equal(overlay.querySelectorAll(".catalog-card").length, 16);
  const card = overlay.querySelector<HTMLElement>(
    '.catalog-card[data-catalog-id="extension:media-control"]',
  );
  assert.ok(card);
  card.querySelector<HTMLButtonElement>(".catalog-install-btn")?.click();
  assert.ok(settings.get().extensions.some((item) => item.id === "catalog-media-control"));
  let updated = host.querySelector<HTMLElement>(
    '.catalog-card[data-catalog-id="extension:media-control"]',
  );
  assert.ok(updated?.classList.contains("installed"));
  assert.ok(updated?.querySelector(".catalog-installed-mark"));
  assert.match(updated?.querySelector(".catalog-install-btn")?.textContent ?? "", /Установлено/);

  updated?.click();
  let detail = host.querySelector<HTMLElement>(".catalog-detail-view");
  assert.ok(detail);
  assert.equal(detail.querySelectorAll(".catalog-shot").length, 3);
  assert.ok(detail.querySelectorAll(".catalog-perm-chip").length > 0);
  assert.ok(detail.querySelector(".catalog-toggle.on"));
  detail.querySelector<HTMLButtonElement>(".catalog-toggle")?.click();
  detail = host.querySelector<HTMLElement>(".catalog-detail-view");
  assert.ok(detail);
  assert.equal(detail.querySelector(".catalog-toggle.on"), null);
  assert.equal(
    settings.get().extensions.find((item) => item.id === "catalog-media-control")?.enabled,
    false,
  );
  detail.querySelector<HTMLButtonElement>(".catalog-btn-danger")?.click();
  assert.equal(
    settings.get().extensions.some((item) => item.id === "catalog-media-control"),
    false,
  );
  assert.equal(host.querySelector(".catalog-detail-view"), null);
  assert.equal(host.querySelectorAll(".catalog-card").length, 16);

  // Escape closes the catalog, while a modal open above it blocks Escape.
  overlay.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(host.querySelector(".customization"), null);
  center.close();
});
