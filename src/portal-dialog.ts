import { resultOr, type DomicileLike, type PortalRequestLike } from "./core";
import { h, icon, replace } from "./dom";

type Lang = "ru" | "en";
type Pair = readonly [number, number];

type AppInfo = { name: string; iconUrl?: string };

type Options = {
  domicile: DomicileLike;
  lang: Lang;
  appInfo: (id: string) => AppInfo | undefined;
  onAnswered: () => void;
};

type DirEntryLike = { name: string; fileType: number };
type StatLike = { fileType?: number; size?: number; modifiedMs?: number };

type FileEntry = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modifiedMs: number | undefined;
};

type PrintOptions = {
  colorMode: number | undefined;
  copies: number;
  media: string | undefined;
  orientation: number | undefined;
  pages: { first: number; last: number }[];
  quality: number | undefined;
  sides: number | undefined;
};

type PrintPrinter = {
  name: string;
  description: string;
  colorModes: number[];
  copiesMax: number;
  media: { name: string; label: string }[];
  orientations: number[];
  pageRanges: boolean;
  qualities: number[];
  sides: number[];
  initial: PrintOptions;
};

// Must match @domicile-desktop/sdk 3.0 PortalAnswerKind.  The older table
// treated Canceled/Refused as 18/19, so Escape sent Agent/Change instead.
const ANSWER = {
  Access: 0,
  AppChooser: 1,
  FileChooser: 2,
  RemoteDesktop: 3,
  InputCapture: 4,
  ScreenCast: 5,
  GlobalShortcuts: 10,
  DynamicLauncher: 11,
  Print: 12,
  SaveToPdf: 13,
  Screenshot: 14,
  ScreenshotWindow: 15,
  ScreenshotBrowserWindow: 16,
  PickColor: 17,
  Agent: 18,
  Change: 19,
  Canceled: 20,
  Refused: 21,
} as const;

const KIND = {
  Access: 0,
  AppChooser: 1,
  FileChooser: 2,
  Inhibit: 3,
  RemoteDesktop: 4,
  InputCapture: 5,
  DynamicLauncher: 6,
  Usb: 7,
  Account: 8,
  GlobalShortcuts: 9,
  Wallpaper: 10,
  ScreenCast: 11,
  Print: 12,
  Screenshot: 13,
  PickColor: 14,
  Agent: 15,
  Unknown: 16,
} as const;

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    request: "Приложение {app} запрашивает доступ",
    requestFrom: "{app} запрашивает доступ",
    cancel: "Отмена",
    close: "Закрыть",
    unsupported: "Эта оболочка пока не умеет отвечать на такой запрос.",
    refused: "Отклонить",
    allow: "Разрешить",
    deny: "Запретить",
    agentTitle: "Агент запрашивает доступ",
    agentBody: "{agent} хочет видеть и использовать рабочий стол. Доступных окон: {count}.",
    agentNote: "Разрешение даёт агенту все окна, указатель и клавиатуру. Его можно отозвать позже.",
    agentAllow: "Разрешить весь стол",

    openTitle: "Открыть файл",
    saveTitle: "Сохранить файл",
    folderTitle: "Выбрать папку",
    open: "Открыть",
    save: "Сохранить",
    choose: "Выбрать",
    home: "Домой",
    desktop: "Рабочий стол",
    documents: "Документы",
    downloads: "Загрузки",
    pictures: "Изображения",
    music: "Музыка",
    videos: "Видео",
    root: "Корень",
    up: "Вверх",
    refresh: "Обновить",
    loading: "Загрузка…",
    empty: "Здесь ничего нет",
    cannotRead: "Не удалось прочитать папку",
    name: "Имя",
    size: "Размер",
    modified: "Изменён",
    files: "Файлов: {count}",
    selectedCount: "Выбрано: {count}",
    fileName: "Имя файла",
    fileNameRequired: "Введите имя файла",
    selectFile: "Выберите файл",
    selectFolder: "Выберите папку",
    saveInto: "Файлы будут сохранены в выбранную папку: {files}",
    allFiles: "Все файлы",
    filter: "Фильтр",
    overwrite: "Файл будет перезаписан, если существует.",
    places: "Места",

    appChooserTitle: "Открыть с помощью",
    noApps: "Нет приложений, которые могут открыть этот файл",
    openWith: "Выберите приложение",
    lastChoice: "Последний выбор",
    contentType: "Тип: {type}",
    filename: "Файл: {name}",

    launcherTitle: "Установить приложение",
    launcherName: "Название",
    launcherInstall: "Установить",
    launcherWeb: "Веб-приложение: {target}",
    launcherNameRequired: "Введите название",
    launcherIcon: "Значок приложения",

    accessTitle: "Запрос приложения",
    accessDeny: "Запретить",
    accessGrant: "Разрешить",
    accessDestructive: "Это действие нельзя отменить.",
    accountName: "Имя: {name}",
    accountTitle: "Доступ к учётной записи",
    accountReason: "Причина: {reason}",
    usbTitle: "Доступ к USB-устройствам",
    usbWritable: "запись",
    usbReadOnly: "только чтение",
    wallpaperTitle: "Сменить обои",
    wallpaperPath: "Изображение: {path}",
    wallpaperBackground: "Рабочий стол",
    wallpaperLockscreen: "Экран блокировки",
    wallpaperBoth: "Рабочий стол и экран блокировки",

    remoteTitle: "Удалённый рабочий стол",
    remoteBody: "Приложение запрашивает управление вводом. Разрешайте только доверенным приложениям.",
    remoteKeyboard: "Клавиатура",
    remotePointer: "Указатель",
    remoteTouchscreen: "Сенсорный экран",
    remoteClipboard: "Буфер обмена",
    remoteShare: "Поделиться",
    inputTitle: "Захват ввода",
    inputBody: "Приложение запрашивает ввод за пределами своего окна.",
    inputShare: "Разрешить захват",

    shortcutsTitle: "Глобальные сочетания клавиш",
    shortcutsBody: "Приложение запрашивает следующие сочетания. Очистите поле, чтобы отказать в сочетании.",
    shortcutsTaken: "Уже занято: {chord} — {app}",
    shortcutsSave: "Сохранить сочетания",

    printTitle: "Печать",
    printPrinter: "Принтер",
    printSavePdf: "Сохранить в PDF",
    printCopies: "Копии",
    printColor: "Цвет",
    printColorColor: "Цветной",
    printColorMono: "Чёрно-белый",
    printSides: "Стороны",
    printSidesOne: "Односторонняя",
    printSidesLong: "Двусторонняя (по длинному краю)",
    printSidesShort: "Двусторонняя (по короткому краю)",
    printQuality: "Качество",
    printQualityDraft: "Черновик",
    printQualityNormal: "Обычное",
    printQualityHigh: "Высокое",
    printOrientation: "Ориентация",
    printPortrait: "Книжная",
    printLandscape: "Альбомная",
    printReverseLandscape: "Альбомная (обратная)",
    printReversePortrait: "Книжная (обратная)",
    printMedia: "Бумага",
    printPages: "Страницы",
    printPagesHint: "Например: 1-3, 5. Пусто — все страницы.",
    printPdfPath: "Файл PDF",
    printPdfPathRequired: "Укажите путь для PDF",
    printPagesInvalid: "Неверный диапазон страниц",
    printAction: "Печать",

    castTitle: "Поделиться экраном",
    castBody: "Выберите, что записывать. Приложение получит только выбранное.",
    castMultiple: "Можно выбрать несколько источников",
    castWindow: "Окно",
    castMonitor: "Монитор",
    castBrowser: "Вкладка браузера",
    castRegion: "Область экрана",
    castRegionAction: "Выделить область…",
    castRegionHint: "Перетащите рамку по изображению. Esc — отмена.",
    castSelectRegion: "Выделить область",
    castShare: "Поделиться",
    castNothing: "Выберите хотя бы один источник",
    castUnknown: "Источник",

    shotTitle: "Снимок экрана",
    shotFull: "Весь экран",
    shotMonitor: "Мониторы",
    shotWindows: "Окна",
    shotCopy: "Скопировать в буфер обмена",
    shotTake: "Сделать снимок",
    shotHint: "Перетащите рамку, чтобы выбрать область, или выберите окно.",
    shotArea: "Область {width}×{height}",
    shotWindow: "Снимок окна",

    pickTitle: "Выбор цвета",
    pickHint: "Щёлкните по изображению, чтобы выбрать цвет",
    pickColor: "Цвет: {value}",

    unknownTitle: "Неизвестный запрос",
  },
  en: {
    request: "{app} requests access",
    requestFrom: "{app} requests access",
    cancel: "Cancel",
    close: "Close",
    unsupported: "This shell cannot answer this kind of request yet.",
    refused: "Refuse",
    allow: "Allow",
    deny: "Deny",
    agentTitle: "An agent requests access",
    agentBody: "{agent} wants to see and use the desk. Windows available: {count}.",
    agentNote: "Allowing gives the agent every window, the pointer and the keyboard. You can revoke it later.",
    agentAllow: "Allow the whole desk",

    openTitle: "Open file",
    saveTitle: "Save file",
    folderTitle: "Choose a folder",
    open: "Open",
    save: "Save",
    choose: "Choose",
    home: "Home",
    desktop: "Desktop",
    documents: "Documents",
    downloads: "Downloads",
    pictures: "Pictures",
    music: "Music",
    videos: "Videos",
    root: "Root",
    up: "Up",
    refresh: "Refresh",
    loading: "Loading…",
    empty: "Nothing here",
    cannotRead: "Could not read the folder",
    name: "Name",
    size: "Size",
    modified: "Modified",
    files: "Files: {count}",
    selectedCount: "Selected: {count}",
    fileName: "File name",
    fileNameRequired: "Enter a file name",
    selectFile: "Select a file",
    selectFolder: "Select a folder",
    saveInto: "The files will be saved into the chosen folder: {files}",
    allFiles: "All files",
    filter: "Filter",
    overwrite: "The file will be overwritten if it exists.",
    places: "Places",

    appChooserTitle: "Open with",
    noApps: "No applications can open this file",
    openWith: "Choose an application",
    lastChoice: "Last choice",
    contentType: "Type: {type}",
    filename: "File: {name}",

    launcherTitle: "Install application",
    launcherName: "Name",
    launcherInstall: "Install",
    launcherWeb: "Web app: {target}",
    launcherNameRequired: "Enter a name",
    launcherIcon: "Application icon",

    accessTitle: "Application request",
    accessDeny: "Deny",
    accessGrant: "Allow",
    accessDestructive: "This action cannot be undone.",
    accountName: "Name: {name}",
    accountTitle: "Account access",
    accountReason: "Reason: {reason}",
    usbTitle: "USB device access",
    usbWritable: "write",
    usbReadOnly: "read only",
    wallpaperTitle: "Change wallpaper",
    wallpaperPath: "Image: {path}",
    wallpaperBackground: "Desktop",
    wallpaperLockscreen: "Lock screen",
    wallpaperBoth: "Desktop and lock screen",

    remoteTitle: "Remote desktop",
    remoteBody: "The application requests input control. Only allow applications you trust.",
    remoteKeyboard: "Keyboard",
    remotePointer: "Pointer",
    remoteTouchscreen: "Touchscreen",
    remoteClipboard: "Clipboard",
    remoteShare: "Share",
    inputTitle: "Input capture",
    inputBody: "The application requests input outside its own window.",
    inputShare: "Allow capture",

    shortcutsTitle: "Global shortcuts",
    shortcutsBody: "The application requests the following shortcuts. Clear a field to refuse that shortcut.",
    shortcutsTaken: "Already taken: {chord} — {app}",
    shortcutsSave: "Save shortcuts",

    printTitle: "Print",
    printPrinter: "Printer",
    printSavePdf: "Save to PDF",
    printCopies: "Copies",
    printColor: "Color",
    printColorColor: "Color",
    printColorMono: "Monochrome",
    printSides: "Sides",
    printSidesOne: "One-sided",
    printSidesLong: "Two-sided (long edge)",
    printSidesShort: "Two-sided (short edge)",
    printQuality: "Quality",
    printQualityDraft: "Draft",
    printQualityNormal: "Normal",
    printQualityHigh: "High",
    printOrientation: "Orientation",
    printPortrait: "Portrait",
    printLandscape: "Landscape",
    printReverseLandscape: "Reverse landscape",
    printReversePortrait: "Reverse portrait",
    printMedia: "Paper",
    printPages: "Pages",
    printPagesHint: "For example: 1-3, 5. Empty prints every page.",
    printPdfPath: "PDF file",
    printPdfPathRequired: "Enter a PDF path",
    printPagesInvalid: "Invalid page range",
    printAction: "Print",

    castTitle: "Share screen",
    castBody: "Choose what to record. The application receives only what you pick.",
    castMultiple: "You may pick more than one source",
    castWindow: "Window",
    castMonitor: "Monitor",
    castBrowser: "Browser tab",
    castRegion: "Screen region",
    castRegionAction: "Select a region…",
    castRegionHint: "Drag a frame over the image. Esc cancels.",
    castSelectRegion: "Select a region",
    castShare: "Share",
    castNothing: "Choose at least one source",
    castUnknown: "Source",

    shotTitle: "Screenshot",
    shotFull: "Full screen",
    shotMonitor: "Monitors",
    shotWindows: "Windows",
    shotCopy: "Copy to clipboard",
    shotTake: "Take screenshot",
    shotHint: "Drag a frame to choose an area, or pick a window.",
    shotArea: "Area {width}×{height}",
    shotWindow: "Window screenshot",

    pickTitle: "Pick a color",
    pickHint: "Click the image to pick a color",
    pickColor: "Color: {value}",

    unknownTitle: "Unknown request",
  },
};

const obj = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const str = (value: unknown, fallback = ""): string =>
  typeof value === "string" ? value : fallback;

const num = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

const bool = (value: unknown): boolean => value === true;

const arr = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const pair = (value: unknown): Pair => {
  const items = arr(value);
  return [num(items[0]), num(items[1])];
};

const at = <T>(list: readonly T[], index: number): T | undefined => list[index];

const prettifyId = (id: string): string =>
  id
    .replace(/\.desktop$/i, "")
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const join = (base: string, name: string): string =>
  name.startsWith("/") ? name : base === "/" ? `/${name}` : `${base.replace(/\/+$/, "")}/${name}`;

const parent = (path: string): string => {
  const trimmed = path.replace(/\/+$/, "");
  if (trimmed === "" || trimmed === "/") return "/";
  const index = trimmed.lastIndexOf("/");
  return index <= 0 ? "/" : trimmed.slice(0, index);
};

const baseName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() ?? path;

const normalise = (path: string, home: string): string => {
  let value = path.trim();
  if (value === "~") value = home;
  else if (value.startsWith("~/")) value = join(home, value.slice(2));
  if (!value.startsWith("/")) value = join(home, value);
  const trimmed = value.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
};

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const formatDate = (value: number | undefined): string => {
  if (value === undefined) return "";
  return new Date(value).toLocaleDateString(undefined, {
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  });
};

export class PortalDialogHost {
  private readonly options: Options;
  private readonly host: HTMLElement;
  private text: Record<string, string>;
  private currentId: number | null = null;
  private current: HTMLElement | null = null;

  constructor(options: Options, host: HTMLElement) {
    this.options = options;
    this.host = host;
    this.text = TEXT[options.lang];
  }

  setLanguage(lang: Lang): void {
    this.text = TEXT[lang];
  }

  render(requests: readonly PortalRequestLike[] | undefined, locked: boolean): void {
    if (locked || requests === undefined) {
      this.close();
      return;
    }
    const request = requests.find((item) => item.kind !== KIND.Inhibit);
    if (request === undefined) {
      this.close();
      return;
    }
    if (this.currentId === request.id && this.current !== null && this.current.isConnected) {
      return;
    }
    this.close();
    let element: HTMLElement;
    try {
      element = this.build(request);
    } catch (error) {
      console.error("infinity-domicile: portal dialog failed", error);
      this.answer(request, { kind: ANSWER.Refused });
      return;
    }
    this.currentId = request.id;
    this.current = element;
    this.host.append(element);
    queueMicrotask(() => {
      const focusable = element.querySelector<HTMLElement>(
        "input:not([disabled]), select:not([disabled]), button.primary-button, button.secondary-button",
      );
      focusable?.focus();
    });
  }

  close(): void {
    this.current?.remove();
    this.current = null;
    this.currentId = null;
  }

  private t(key: string, values?: Record<string, string | number>): string {
    let value = this.text[key] ?? key;
    for (const [name, replacement] of Object.entries(values ?? {})) {
      value = value.replaceAll(`{${name}}`, String(replacement));
    }
    return value;
  }

  private appName(id: string): string {
    if (id === "") return "Application";
    return this.options.appInfo(id)?.name ?? prettifyId(id);
  }

  private appLine(request: PortalRequestLike): string {
    if (request.appId === "") return "";
    return this.t("requestFrom", { app: this.appName(request.appId) });
  }

  private answer(request: PortalRequestLike, value: Record<string, unknown>): void {
    try {
      this.options.domicile.portals.answer(request.id, value);
    } catch (error) {
      console.error("infinity-domicile: portal answer failed", error);
    }
    this.close();
    window.setTimeout(() => this.options.onAnswered(), 60);
  }

  private cancel(request: PortalRequestLike): void {
    this.answer(request, {
      kind: request.kind === KIND.Unknown ? ANSWER.Refused : ANSWER.Canceled,
    });
  }

  private backdrop(dialog: HTMLElement, request: PortalRequestLike, extraClass = ""): HTMLElement {
    const backdrop = h("div", {
      class: `portal-backdrop ${extraClass}`.trim(),
      attrs: { tabindex: "-1" },
    });
    backdrop.append(dialog);
    const cancel = (): void => this.cancel(request);
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) cancel();
    });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    });
    return backdrop;
  }

  private dialog(
    title: string,
    request: PortalRequestLike,
    content: HTMLElement,
    buttons: HTMLElement,
    extraClass = "",
    bodyText?: string,
  ): HTMLElement {
    const heading = h(
      "div",
      { class: "portal-heading" },
      h("h2", { text: title }),
      request.appId === ""
        ? null
        : h("p", { class: "portal-app", text: this.appLine(request) }),
      bodyText === undefined
        ? null
        : h("p", { class: "portal-body", text: bodyText }),
    );
    const dialog = h(
      "div",
      {
        class: `portal-dialog ${extraClass}`.trim(),
        attrs: { role: "dialog", "aria-modal": "true", tabindex: "-1" },
      },
      h(
        "div",
        { class: "portal-dialog-head" },
        heading,
        h(
          "button",
          {
            class: "portal-icon-button",
            attrs: { type: "button", "aria-label": this.t("close"), title: this.t("close") },
            on: { click: () => this.cancel(request) },
          },
          icon("close", 15),
        ),
      ),
      content,
      buttons,
    );
    return dialog;
  }

  private buttons(...children: (HTMLElement | null)[]): HTMLElement {
    return h("div", { class: "portal-buttons" }, ...children);
  }

  private build(request: PortalRequestLike): HTMLElement {
    switch (request.kind) {
      case KIND.FileChooser:
        return this.buildFileChooser(request);
      case KIND.AppChooser:
        return this.buildAppChooser(request);
      case KIND.DynamicLauncher:
        return this.buildLauncher(request);
      case KIND.Access:
        return this.buildAccess(request);
      case KIND.Account:
        return this.buildAccount(request);
      case KIND.Usb:
        return this.buildUsb(request);
      case KIND.Wallpaper:
        return this.buildWallpaper(request);
      case KIND.RemoteDesktop:
        return this.buildRemoteDesktop(request);
      case KIND.InputCapture:
        return this.buildInputCapture(request);
      case KIND.GlobalShortcuts:
        return this.buildShortcuts(request);
      case KIND.Print:
        return this.buildPrint(request);
      case KIND.ScreenCast:
        return this.buildScreenCast(request);
      case KIND.Screenshot:
        return this.buildScreenshot(request);
      case KIND.PickColor:
        return this.buildPickColor(request);
      case KIND.Agent:
        return this.buildAgent(request);
      default:
        return this.buildUnknown(request);
    }
  }

  /* ---------------------------------------------------------------- */
  /* File chooser                                                      */
  /* ---------------------------------------------------------------- */

  private buildFileChooser(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const home = str(body.home, "/home/infinity") || "/home/infinity";
    const mode = num(body.mode, 0);
    const directoryMode = bool(body.directory) || mode === 2;
    const multiple = bool(body.multiple) && mode === 0 && !directoryMode;
    const filters = arr(body.filters).map((item) => {
      const filter = obj(item);
      return {
        name: str(filter.name),
        extensions: arr(filter.extensions)
          .filter((extension): extension is string => typeof extension === "string")
          .map((extension) => extension.toLowerCase()),
      };
    });
    let filterIndex: number | undefined =
      typeof body.currentFilter === "number" &&
      body.currentFilter >= 0 &&
      body.currentFilter < filters.length
        ? body.currentFilter
        : filters.length > 0
          ? 0
          : undefined;
    let folder = normalise(str(body.currentFolder, home) || home, home);
    let fileName = str(body.currentName);
    let entries: FileEntry[] = [];
    const selected = new Set<string>();
    const choices = new Map<string, string>();
    for (const raw of arr(body.choices)) {
      const choice = obj(raw);
      const id = str(choice.id);
      if (id === "") continue;
      const options = arr(choice.options).map((option) => obj(option));
      const first = at(options, 0);
      choices.set(id, str(choice.initial, options.length === 0 ? "true" : str(first?.id)));
    }

    const title =
      str(body.title) ||
      (mode === 2 ? this.t("folderTitle") : mode === 1 ? this.t("saveTitle") : this.t("openTitle"));
    const acceptLabel =
      str(body.acceptLabel) ||
      (mode === 0 ? (directoryMode ? this.t("choose") : this.t("open")) : mode === 1 ? this.t("save") : this.t("choose"));

    const list = h("div", { class: "portal-file-list" });
    const crumbs = h("div", { class: "portal-file-crumbs" });
    const status = h("span", { class: "portal-file-status" });
    const pathInput = h("input", {
      class: "portal-file-path",
      attrs: { type: "text", spellcheck: "false", "aria-label": this.t("name") },
    }) as HTMLInputElement;
    pathInput.value = folder;

    const filterSelect = h("select", {
      class: "portal-file-select",
      attrs: { "aria-label": this.t("filter") },
    }) as HTMLSelectElement;
    if (filters.length > 0) {
      for (const [index, filter] of filters.entries()) {
        filterSelect.append(
          h("option", {
            text:
              filter.name !== ""
                ? filter.name
                : filter.extensions.length === 0
                  ? this.t("allFiles")
                  : filter.extensions.map((extension) => `*.${extension}`).join(", "),
            attrs: { value: String(index) },
          }),
        );
      }
      filterSelect.value = String(filterIndex ?? 0);
    }

    const matchesFilter = (name: string): boolean => {
      if (filterIndex === undefined) return true;
      const extensions = at(filters, filterIndex)?.extensions ?? [];
      if (extensions.length === 0) return true;
      const lower = name.toLowerCase();
      return extensions.some((extension) => lower.endsWith(`.${extension}`));
    };

    const renderStatus = (): void => {
      const count = selected.size;
      status.textContent =
        count > 0 ? this.t("selectedCount", { count }) : this.t("files", { count: entries.length });
    };

    const accept = (): void => {
      let paths: string[];
      if (mode === 2) {
        paths = [folder];
      } else if (mode === 1) {
        const name = fileName.trim();
        if (name === "") {
          status.textContent = this.t("fileNameRequired");
          pathInput.focus();
          return;
        }
        paths = [join(folder, name)];
      } else {
        const chosen = [...selected];
        if (chosen.length === 0) {
          if (directoryMode) {
            paths = [folder];
          } else {
            status.textContent = directoryMode ? this.t("selectFolder") : this.t("selectFile");
            return;
          }
        } else {
          paths = chosen;
        }
      }
      this.answer(request, {
        kind: ANSWER.FileChooser,
        chosen: {
          choices,
          currentFilter: filterIndex,
          paths,
        },
      });
    };

    const renderCrumbs = (): void => {
      const nodes: HTMLElement[] = [
        h("button", {
          class: "portal-file-crumb",
          text: "/",
          attrs: { type: "button" },
          on: { click: () => void load("/") },
        }),
      ];
      let path = "";
      for (const part of folder.split("/").filter(Boolean)) {
        path += `/${part}`;
        const target = path;
        nodes.push(h("span", { class: "portal-file-crumb-sep", text: "›" }));
        nodes.push(
          h("button", {
            class: "portal-file-crumb",
            text: part,
            attrs: { type: "button" },
            on: { click: () => void load(target) },
          }),
        );
      }
      replace(crumbs, ...nodes);
    };

    const renderList = (): void => {
      const visible = entries.filter((entry) => {
        if (directoryMode && !entry.directory) return false;
        if (entry.directory) return true;
        return matchesFilter(entry.name);
      });
      if (visible.length === 0) {
        replace(list, h("div", { class: "portal-file-empty", text: this.t("empty") }));
        renderStatus();
        return;
      }
      replace(
        list,
        ...visible.map((entry) => {
          const row = h(
            "button",
            {
              class: `portal-file-row ${selected.has(entry.path) ? "selected" : ""}`.trim(),
              attrs: { type: "button" },
              on: {
                click: () => {
                  if (entry.directory || mode === 0) {
                    if (multiple) {
                      if (selected.has(entry.path)) selected.delete(entry.path);
                      else selected.add(entry.path);
                    } else {
                      selected.clear();
                      selected.add(entry.path);
                    }
                  } else {
                    selected.clear();
                    selected.add(entry.path);
                    fileName = entry.name;
                    nameInput.value = fileName;
                  }
                  renderList();
                },
                dblclick: () => {
                  if (entry.directory) {
                    void load(entry.path);
                  } else if (mode === 0) {
                    selected.clear();
                    selected.add(entry.path);
                    renderList();
                    accept();
                  } else {
                    fileName = entry.name;
                    nameInput.value = fileName;
                    accept();
                  }
                },
              },
            },
            h("span", { class: "portal-file-icon" }, icon(entry.directory ? "folder" : "file", 16)),
            h("span", { class: "portal-file-name", text: entry.name }),
            h("span", { class: "portal-file-size", text: entry.directory ? "" : formatSize(entry.size) }),
            h("span", { class: "portal-file-date", text: formatDate(entry.modifiedMs) }),
          );
          return row;
        }),
      );
      renderStatus();
    };

    const load = async (target: string): Promise<void> => {
      folder = normalise(target, home);
      pathInput.value = folder;
      selected.clear();
      status.textContent = this.t("loading");
      replace(list, h("div", { class: "portal-file-empty", text: this.t("loading") }));
      renderCrumbs();
      try {
        const raw = resultOr<DirEntryLike[]>(await this.options.domicile.files.readDir(folder), []);
        entries = await Promise.all(
          raw.map(async (entry) => {
            const path = join(folder, entry.name);
            let stat: StatLike = {};
            try {
              stat = resultOr<StatLike>(await this.options.domicile.files.stat(path), {});
            } catch {
              // The entry may have vanished between readDir and stat.
            }
            return {
              name: entry.name,
              path,
              directory: entry.fileType === 1 || stat.fileType === 1,
              size: typeof stat.size === "number" ? stat.size : 0,
              modifiedMs: typeof stat.modifiedMs === "number" ? stat.modifiedMs : undefined,
            };
          }),
        );
        entries.sort((first, second) =>
          first.directory !== second.directory
            ? first.directory
              ? -1
              : 1
            : first.name.localeCompare(second.name),
        );
        renderList();
      } catch {
        entries = [];
        replace(list, h("div", { class: "portal-file-empty", text: this.t("cannotRead") }));
        status.textContent = this.t("cannotRead");
      }
    };

    pathInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void load(pathInput.value);
      }
    });
    filterSelect.addEventListener("change", () => {
      filterIndex = filterSelect.value === "" ? undefined : Number(filterSelect.value);
      renderList();
    });

    const nameInput = h("input", {
      class: "portal-file-name-input",
      attrs: { type: "text", spellcheck: "false", "aria-label": this.t("fileName") },
    }) as HTMLInputElement;
    nameInput.value = fileName;
    nameInput.addEventListener("input", () => {
      fileName = nameInput.value;
    });
    nameInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        accept();
      }
    });

    const tool = (iconName: string, label: string, action: () => void): HTMLElement =>
      h(
        "button",
        {
          class: "portal-icon-button",
          attrs: { type: "button", title: label, "aria-label": label },
          on: { click: action },
        },
        icon(iconName, 16),
      );

    const toolbar = h(
      "div",
      { class: "portal-file-toolbar" },
      tool("arrowUp", this.t("up"), () => void load(parent(folder))),
      tool("refresh", this.t("refresh"), () => void load(folder)),
      pathInput,
      filters.length > 0 ? filterSelect : null,
    );

    const place = (label: string, target: string): HTMLElement =>
      h("button", {
        class: "portal-file-place",
        text: label,
        attrs: { type: "button" },
        on: { click: () => void load(target) },
      });

    const sidebar = h(
      "aside",
      { class: "portal-file-sidebar" },
      h("div", { class: "portal-file-sidebar-title", text: this.t("places") }),
      place(this.t("home"), home),
      place(this.t("desktop"), join(home, "Desktop")),
      place(this.t("documents"), join(home, "Documents")),
      place(this.t("downloads"), join(home, "Downloads")),
      place(this.t("pictures"), join(home, "Pictures")),
      place(this.t("music"), join(home, "Music")),
      place(this.t("videos"), join(home, "Videos")),
      place(this.t("root"), "/"),
    );

    const optionsBlock = h("div", { class: "portal-file-options" });
    for (const raw of arr(body.choices)) {
      const choice = obj(raw);
      const id = str(choice.id);
      if (id === "") continue;
      const label = str(choice.label, id);
      const options = arr(choice.options).map((option) => obj(option));
      if (options.length === 0) {
        const checkbox = h("input", {
          attrs: {
            type: "checkbox",
            ...(choices.get(id) === "true" ? { checked: true } : {}),
          },
        }) as HTMLInputElement;
        checkbox.addEventListener("change", () => choices.set(id, checkbox.checked ? "true" : "false"));
        optionsBlock.append(
          h("label", { class: "portal-file-choice" }, checkbox, h("span", { text: label })),
        );
      } else {
        const select = h("select", { class: "portal-file-select" }) as HTMLSelectElement;
        for (const option of options) {
          select.append(
            h("option", {
              text: str(option.label, str(option.id)),
              attrs: { value: str(option.id) },
            }),
          );
        }
        select.value = choices.get(id) ?? "";
        select.addEventListener("change", () => choices.set(id, select.value));
        optionsBlock.append(
          h("label", { class: "portal-file-choice" }, h("span", { text: label }), select),
        );
      }
    }

    const saveRow =
      mode === 1
        ? h(
            "div",
            { class: "portal-file-saverow" },
            h("label", { class: "portal-file-field" }, h("span", { text: this.t("fileName") }), nameInput),
            h("span", { class: "portal-file-note", text: this.t("overwrite") }),
          )
        : mode === 2
          ? h("div", {
              class: "portal-file-note",
              text: this.t("saveInto", { files: arr(body.files).map((file) => str(file)).join(", ") }),
            })
          : null;

    const main = h(
      "section",
      { class: "portal-file-main" },
      toolbar,
      crumbs,
      list,
      saveRow,
      optionsBlock.childElementCount > 0 ? optionsBlock : null,
    );

    const dialog = this.dialog(
      title,
      request,
      h("div", { class: "portal-file-body" }, sidebar, main),
      this.buttons(
        status,
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: acceptLabel,
          attrs: { type: "button" },
          on: { click: accept },
        }),
      ),
      "portal-file-dialog",
    );
    void load(folder);
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* App chooser                                                       */
  /* ---------------------------------------------------------------- */

  private buildAppChooser(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const choices = arr(body.choices).filter((choice): choice is string => typeof choice === "string");
    let selected = str(body.lastChoice);
    if (!choices.includes(selected)) selected = at(choices, 0) ?? "";
    const status = h("span", { class: "portal-file-status" });
    const rows: HTMLElement[] = [];
    for (const id of choices) {
      const info = this.options.appInfo(id);
      const row = h(
        "button",
        {
          class: "portal-pick-row",
          attrs: { type: "button", "data-choice": id },
        },
        info?.iconUrl !== undefined
          ? h("img", { class: "portal-app-icon", attrs: { src: info.iconUrl, alt: "" } })
          : h("span", { class: "portal-app-letter", text: (info?.name ?? prettifyId(id)).charAt(0) }),
        h(
          "span",
          { class: "portal-pick-copy" },
          h("strong", { text: info?.name ?? prettifyId(id) }),
          h("span", { class: "portal-pick-sub", text: id }),
        ),
      );
      rows.push(row);
    }
    const paint = (): void => {
      for (const row of rows) {
        row.classList.toggle("selected", row.dataset.choice === selected);
      }
    };
    for (const row of rows) {
      row.addEventListener("click", () => {
        selected = row.dataset.choice ?? "";
        paint();
      });
    }
    paint();

    const details: string[] = [];
    if (str(body.filename) !== "") details.push(this.t("filename", { name: str(body.filename) }));
    if (str(body.contentType) !== "") details.push(this.t("contentType", { type: str(body.contentType) }));
    if (str(body.uri) !== "") details.push(str(body.uri));

    const content = h(
      "div",
      { class: "portal-app-chooser" },
      h("p", { class: "portal-body", text: this.t("openWith") }),
      details.length > 0 ? h("p", { class: "portal-file-note", text: details.join(" · ") }) : null,
      h("div", { class: "portal-app-list" }, ...rows),
    );

    const dialog = this.dialog(
      this.t("appChooserTitle"),
      request,
      content,
      this.buttons(
        status,
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("open"),
          attrs: { type: "button" },
          on: {
            click: () => {
              if (selected === "") {
                status.textContent = this.t("noApps");
                return;
              }
              this.answer(request, { kind: ANSWER.AppChooser, choice: selected });
            },
          },
        }),
      ),
      "portal-chooser-dialog",
    );
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* Dynamic launcher                                                  */
  /* ---------------------------------------------------------------- */

  private buildLauncher(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const suggested = str(body.name, "Application") || "Application";
    const editable = bool(body.editableName);
    const iconUrl = str(body.icon);
    const target = str(body.target);
    let name = suggested;
    const input = h("input", {
      class: "portal-file-name-input",
      attrs: {
        type: "text",
        spellcheck: "false",
        ...(editable ? {} : { readonly: true }),
      },
    }) as HTMLInputElement;
    input.value = suggested;
    input.addEventListener("input", () => {
      name = input.value;
    });
    const status = h("span", { class: "portal-file-status" });
    const content = h(
      "div",
      { class: "portal-launcher" },
      h(
        "div",
        { class: "portal-launcher-preview" },
        iconUrl !== ""
          ? h("img", { class: "portal-launcher-icon", attrs: { src: iconUrl, alt: "" } })
          : h("span", { class: "portal-app-letter large", text: suggested.charAt(0) }),
        h(
          "div",
          { class: "portal-launcher-copy" },
          editable
            ? h("label", { class: "portal-file-field" }, h("span", { text: this.t("launcherName") }), input)
            : h("strong", { text: suggested }),
          target === "" ? null : h("p", { class: "portal-file-note", text: this.t("launcherWeb", { target }) }),
        ),
      ),
    );
    const dialog = this.dialog(
      this.t("launcherTitle"),
      request,
      content,
      this.buttons(
        status,
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("launcherInstall"),
          attrs: { type: "button" },
          on: {
            click: () => {
              const value = name.trim();
              if (value === "") {
                status.textContent = this.t("launcherNameRequired");
                input.focus();
                return;
              }
              this.answer(request, { kind: ANSWER.DynamicLauncher, name: value });
            },
          },
        }),
      ),
      "portal-launcher-dialog",
    );
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* Access, account, USB and wallpaper                                */
  /* ---------------------------------------------------------------- */

  private buildAgent(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const agent = str(body.agent) || this.appName(request.appId) || "Agent";
    const count = arr(body.windows).length;
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", {
        class: "portal-body",
        text: this.t("agentBody", { agent, count }),
      }),
      h("p", { class: "portal-danger-note", text: this.t("agentNote") }),
    );
    const dialog = this.dialog(
      this.t("agentTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("deny"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button danger",
          text: this.t("agentAllow"),
          attrs: { type: "button" },
          on: {
            click: () =>
              this.answer(request, {
                kind: ANSWER.Agent,
                reach: { kind: "desk" },
                remember: false,
              }),
          },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildAccess(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const destructive = bool(body.destructive);
    const title = str(body.title) || this.t("accessTitle");
    const pieces: string[] = [];
    if (str(body.subtitle) !== "") pieces.push(str(body.subtitle));
    if (str(body.body) !== "") pieces.push(str(body.body));
    const content = h(
      "div",
      { class: "portal-access" },
      pieces.length > 0 ? h("p", { class: "portal-body", text: pieces.join("\n") }) : null,
      destructive
        ? h("p", { class: "portal-danger-note", text: this.t("accessDestructive") })
        : null,
    );
    const dialog = this.dialog(
      title,
      request,
      content,
      this.buttons(
        h("button", {
          class: `secondary-button ${destructive ? "danger" : ""}`.trim(),
          text: str(body.denyLabel) || this.t("accessDeny"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: `primary-button ${destructive ? "danger" : ""}`.trim(),
          text: str(body.grantLabel) || this.t("accessGrant"),
          attrs: { type: "button" },
          on: { click: () => this.answer(request, { kind: ANSWER.Access }) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildAccount(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const lines: string[] = [];
    if (str(body.name) !== "") lines.push(this.t("accountName", { name: str(body.name) }));
    if (str(body.reason) !== "") lines.push(this.t("accountReason", { reason: str(body.reason) }));
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: lines.join("\n") || this.t("accessTitle") }),
    );
    const dialog = this.dialog(
      this.t("accountTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("deny"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("allow"),
          attrs: { type: "button" },
          on: { click: () => this.answer(request, { kind: ANSWER.Access }) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildUsb(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const devices = arr(body.devices).map((item) => obj(item));
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: this.t("usbTitle") }),
      h(
        "div",
        { class: "portal-device-list" },
        ...devices.map((device) =>
          h(
            "div",
            { class: "portal-device" },
            h("strong", {
              text: [str(device.vendor), str(device.product)].filter(Boolean).join(" ") || str(device.id),
            }),
            h("span", {
              class: "portal-pick-sub",
              text: `${str(device.id)} · ${bool(device.writable) ? this.t("usbWritable") : this.t("usbReadOnly")}`,
            }),
          ),
        ),
      ),
    );
    const dialog = this.dialog(
      this.t("usbTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("deny"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("allow"),
          attrs: { type: "button" },
          on: { click: () => this.answer(request, { kind: ANSWER.Access }) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildWallpaper(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const target = num(body.setOn, 0);
    const targetLabel =
      target === 1
        ? this.t("wallpaperLockscreen")
        : target === 2
          ? this.t("wallpaperBoth")
          : this.t("wallpaperBackground");
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: `${targetLabel}\n${this.t("wallpaperPath", { path: str(body.path) })}` }),
    );
    const dialog = this.dialog(
      this.t("wallpaperTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("allow"),
          attrs: { type: "button" },
          on: { click: () => this.answer(request, { kind: ANSWER.Access }) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* Input control                                                     */
  /* ---------------------------------------------------------------- */

  private deviceChecks(body: Record<string, unknown>): {
    element: HTMLElement;
    values: () => { keyboard: boolean; pointer: boolean; touchscreen: boolean };
  } {
    const devices = obj(body.devices);
    const checkboxes: Record<string, HTMLInputElement> = {};
    const rows: HTMLElement[] = [];
    for (const [key, label] of [
      ["keyboard", this.t("remoteKeyboard")],
      ["pointer", this.t("remotePointer")],
      ["touchscreen", this.t("remoteTouchscreen")],
    ] as const) {
      const checkbox = h("input", {
        attrs: {
          type: "checkbox",
          ...(bool(devices[key]) ? { checked: true, disabled: deviceDisabled(devices, key) } : {}),
        },
      }) as HTMLInputElement;
      checkboxes[key] = checkbox;
      rows.push(h("label", { class: "portal-file-choice" }, checkbox, h("span", { text: label })));
    }
    return {
      element: h("div", { class: "portal-device-list" }, ...rows),
      values: () => ({
        keyboard: checkboxes.keyboard?.checked === true,
        pointer: checkboxes.pointer?.checked === true,
        touchscreen: checkboxes.touchscreen?.checked === true,
      }),
    };
  }

  private buildRemoteDesktop(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const devices = this.deviceChecks(body);
    const clipboardRequested = bool(body.clipboard);
    const clipboard = h("input", {
      attrs: { type: "checkbox", ...(clipboardRequested ? { checked: true } : {}) },
    }) as HTMLInputElement;
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: this.t("remoteBody") }),
      devices.element,
      clipboardRequested
        ? h("label", { class: "portal-file-choice" }, clipboard, h("span", { text: this.t("remoteClipboard") }))
        : null,
    );
    const dialog = this.dialog(
      this.t("remoteTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("remoteShare"),
          attrs: { type: "button" },
          on: {
            click: () =>
              this.answer(request, {
                kind: ANSWER.RemoteDesktop,
                devices: devices.values(),
                clipboard: clipboard.checked,
              }),
          },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildInputCapture(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const devices = this.deviceChecks(body);
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: this.t("inputBody") }),
      devices.element,
    );
    const dialog = this.dialog(
      this.t("inputTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("inputShare"),
          attrs: { type: "button" },
          on: { click: () => this.answer(request, { kind: ANSWER.InputCapture }) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildShortcuts(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const shortcuts = arr(body.shortcuts).map((item) => obj(item));
    const taken = arr(body.taken).map((item) => obj(item));
    const values = new Map<string, string>();
    const rows: HTMLElement[] = [];
    for (const shortcut of shortcuts) {
      const id = str(shortcut.id);
      const trigger = str(shortcut.trigger);
      values.set(id, trigger);
      const input = h("input", {
        class: "portal-file-name-input portal-shortcut-input",
        attrs: { type: "text", spellcheck: "false" },
      }) as HTMLInputElement;
      input.value = trigger;
      input.addEventListener("input", () => values.set(id, input.value));
      rows.push(
        h(
          "div",
          { class: "portal-shortcut" },
          h("span", { class: "portal-shortcut-label", text: str(shortcut.description, id) }),
          input,
        ),
      );
    }
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: this.t("shortcutsBody") }),
      ...rows,
      taken.length === 0
        ? null
        : h(
            "div",
            { class: "portal-file-note" },
            ...taken.map((item) =>
              h("div", {
                text: this.t("shortcutsTaken", {
                  chord: str(item.chord),
                  app: this.appName(str(item.appId)),
                }),
              }),
            ),
          ),
    );
    const dialog = this.dialog(
      this.t("shortcutsTitle"),
      request,
      content,
      this.buttons(
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("shortcutsSave"),
          attrs: { type: "button" },
          on: {
            click: () =>
              this.answer(request, {
                kind: ANSWER.GlobalShortcuts,
                triggers: [...values.entries()].map(([id, trigger]) =>
                  trigger.trim() === "" ? { id } : { id, trigger: trigger.trim() },
                ),
              }),
          },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* Print                                                             */
  /* ---------------------------------------------------------------- */

  private parsePrinter(value: unknown, fallbackName: string): PrintPrinter {
    const printer = obj(value);
    const fallback: PrintPrinter = {
      name: str(printer.name, fallbackName),
      description: "",
      colorModes: [],
      copiesMax: 99,
      media: [],
      orientations: [],
      pageRanges: false,
      qualities: [],
      sides: [],
      initial: {
        colorMode: undefined,
        copies: 1,
        media: undefined,
        orientation: undefined,
        pages: [],
        quality: undefined,
        sides: undefined,
      },
    };
    const initial = this.parseOptions(obj(printer.initial), fallback);
    return {
      name: str(printer.name, fallbackName),
      description: str(printer.description),
      colorModes: arr(printer.colorModes).map((item) => num(item)),
      copiesMax: Math.max(1, num(printer.copiesMax, 99)),
      media: arr(printer.media).map((item) => {
        const media = obj(item);
        return { name: str(media.name), label: str(media.label, str(media.name)) };
      }),
      orientations: arr(printer.orientations).map((item) => num(item)),
      pageRanges: bool(printer.pageRanges),
      qualities: arr(printer.qualities).map((item) => num(item)),
      sides: arr(printer.sides).map((item) => num(item)),
      initial,
    };
  }

  private parseOptions(value: Record<string, unknown>, printer: PrintPrinter): PrintOptions {
    const pages = arr(value.pages).map((item) => {
      const page = obj(item);
      return { first: num(page.first, 1), last: num(page.last, 1) };
    });
    return {
      colorMode:
        typeof value.colorMode === "number" ? value.colorMode : at(printer.colorModes, 0),
      copies: Math.max(1, num(value.copies, 1)),
      media: typeof value.media === "string" ? value.media : at(printer.media, 0)?.name,
      orientation:
        typeof value.orientation === "number" ? value.orientation : at(printer.orientations, 0),
      pages,
      quality: typeof value.quality === "number" ? value.quality : at(printer.qualities, 0),
      sides: typeof value.sides === "number" ? value.sides : at(printer.sides, 0),
    };
  }

  private parsePages(value: string): { first: number; last: number }[] | null {
    const text = value.trim();
    if (text === "") return [];
    const pages: { first: number; last: number }[] = [];
    for (const piece of text.split(",")) {
      const part = piece.trim();
      const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
      if (match === null) return null;
      const first = Number(match[1]);
      const last = match[2] === undefined ? first : Number(match[2]);
      if (!Number.isFinite(first) || !Number.isFinite(last) || first < 1 || last < first) return null;
      pages.push({ first, last });
    }
    return pages;
  }

  private buildPrint(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const home = str(body.home, "/home/infinity") || "/home/infinity";
    const title = str(body.title, "Document") || "Document";
    const printers = arr(body.printers).map((item, index) => this.parsePrinter(item, `Printer ${index + 1}`));
    const pdf = this.parsePrinter(body.pdf, this.t("printSavePdf"));
    const pdfName = "__pdf__";
    let selectedName = str(body.printer);
    if (!printers.some((printer) => printer.name === selectedName)) {
      selectedName = printers.length > 0 ? (at(printers, 0)?.name ?? pdfName) : pdfName;
    }
    const initialPrinter = printers.find((printer) => printer.name === selectedName) ?? pdf;
    let options = this.parseOptions(initialPrinter.initial as unknown as Record<string, unknown>, initialPrinter);
    let pdfPath = join(home, `${title.replace(/[/\\:*?"<>|]/g, "_")}.pdf`);
    const status = h("span", { class: "portal-file-status" });
    const optionsHost = h("div", { class: "portal-print-options" });
    const pdfField = h("label", { class: "portal-file-field" }, h("span", { text: this.t("printPdfPath") }));

    const select = h("select", { class: "portal-file-select portal-print-printer" }) as HTMLSelectElement;
    for (const printer of printers) {
      select.append(
        h("option", {
          text: printer.description === "" ? printer.name : `${printer.name} — ${printer.description}`,
          attrs: { value: printer.name },
        }),
      );
    }
    select.append(h("option", { text: this.t("printSavePdf"), attrs: { value: pdfName } }));
    select.value = selectedName;

    const selectedPrinter = (): PrintPrinter =>
      selectedName === pdfName ? pdf : (printers.find((printer) => printer.name === selectedName) ?? pdf);

    const field = (label: string, control: HTMLElement): HTMLElement =>
      h("label", { class: "portal-print-field" }, h("span", { text: label }), control);

    const chooseSelect = (
      values: number[],
      labels: string[],
      current: number | undefined,
      onChange: (value: number) => void,
    ): HTMLElement => {
      const element = h("select", { class: "portal-file-select" }) as HTMLSelectElement;
      for (const [index, value] of values.entries()) {
        element.append(
          h("option", {
            text: labels[index] ?? String(value),
            attrs: { value: String(value) },
          }),
        );
      }
      element.value = String(current ?? values[0] ?? "");
      element.addEventListener("change", () => onChange(Number(element.value)));
      return element;
    };

    const renderOptions = (): void => {
      const printer = selectedPrinter();
      options = this.parseOptions(printer.initial as unknown as Record<string, unknown>, printer);
      replace(optionsHost);
      const copies = h("input", {
        class: "portal-file-name-input portal-print-copies",
        attrs: { type: "number", min: "1", max: String(printer.copiesMax) },
      }) as HTMLInputElement;
      copies.value = String(options.copies);
      copies.addEventListener("input", () => {
        options.copies = Math.max(1, Math.min(printer.copiesMax, Number(copies.value) || 1));
      });

      const color = printer.colorModes.length > 0
        ? chooseSelect(
            printer.colorModes,
            printer.colorModes.map((mode) =>
              mode === 1 ? this.t("printColorMono") : this.t("printColorColor"),
            ),
            options.colorMode,
            (value) => {
              options.colorMode = value;
            },
          )
        : null;
      const sides = printer.sides.length > 0
        ? chooseSelect(
            printer.sides,
            printer.sides.map((side) =>
              side === 1
                ? this.t("printSidesLong")
                : side === 2
                  ? this.t("printSidesShort")
                  : this.t("printSidesOne"),
            ),
            options.sides,
            (value) => {
              options.sides = value;
            },
          )
        : null;
      const quality = printer.qualities.length > 0
        ? chooseSelect(
            printer.qualities,
            printer.qualities.map((value) =>
              value === 0
                ? this.t("printQualityDraft")
                : value === 2
                  ? this.t("printQualityHigh")
                  : this.t("printQualityNormal"),
            ),
            options.quality,
            (value) => {
              options.quality = value;
            },
          )
        : null;
      const orientation = printer.orientations.length > 0
        ? chooseSelect(
            printer.orientations,
            printer.orientations.map((value) =>
              value === 1
                ? this.t("printLandscape")
                : value === 2
                  ? this.t("printReverseLandscape")
                  : value === 3
                    ? this.t("printReversePortrait")
                    : this.t("printPortrait"),
            ),
            options.orientation,
            (value) => {
              options.orientation = value;
            },
          )
        : null;
      const media = printer.media.length > 0
        ? (() => {
            const element = h("select", { class: "portal-file-select" }) as HTMLSelectElement;
            for (const item of printer.media) {
              element.append(h("option", { text: item.label || item.name, attrs: { value: item.name } }));
            }
            element.value = options.media ?? at(printer.media, 0)?.name ?? "";
            element.addEventListener("change", () => {
              options.media = element.value;
            });
            return element;
          })()
        : null;

      const pages = h("input", {
        class: "portal-file-name-input",
        attrs: { type: "text", placeholder: "1-3, 5", spellcheck: "false" },
      }) as HTMLInputElement;
      if (printer.pageRanges) {
        pages.addEventListener("input", () => {
          const parsed = this.parsePages(pages.value);
          if (parsed !== null) options.pages = parsed;
        });
      }

      replace(
        optionsHost,
        h("div", { class: "portal-print-grid" },
          field(this.t("printCopies"), copies),
          color === null ? null : field(this.t("printColor"), color),
          sides === null ? null : field(this.t("printSides"), sides),
          quality === null ? null : field(this.t("printQuality"), quality),
          orientation === null ? null : field(this.t("printOrientation"), orientation),
          media === null ? null : field(this.t("printMedia"), media),
          printer.pageRanges ? field(this.t("printPages"), pages) : null,
        ),
        printer.pageRanges ? h("span", { class: "portal-file-note", text: this.t("printPagesHint") }) : null,
      );

      const pathInput = h("input", {
        class: "portal-file-name-input",
        attrs: { type: "text", spellcheck: "false" },
      }) as HTMLInputElement;
      pathInput.value = pdfPath;
      pathInput.addEventListener("input", () => {
        pdfPath = pathInput.value;
      });
      replace(
        pdfField,
        h("span", { text: this.t("printPdfPath") }),
        pathInput,
      );
      pdfField.style.display = selectedName === pdfName ? "" : "none";
    };

    select.addEventListener("change", () => {
      selectedName = select.value;
      renderOptions();
    });
    renderOptions();

    const content = h(
      "div",
      { class: "portal-print" },
      h("p", { class: "portal-body", text: title }),
      h("label", { class: "portal-print-field" }, h("span", { text: this.t("printPrinter") }), select),
      optionsHost,
      pdfField,
    );

    const dialog = this.dialog(
      this.t("printTitle"),
      request,
      content,
      this.buttons(
        status,
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: str(body.acceptLabel) || this.t("printAction"),
          attrs: { type: "button" },
          on: {
            click: () => {
              if (selectedName === pdfName) {
                if (pdfPath.trim() === "") {
                  status.textContent = this.t("printPdfPathRequired");
                  return;
                }
                this.answer(request, {
                  kind: ANSWER.SaveToPdf,
                  path: pdfPath.trim(),
                  options,
                });
                return;
              }
              const pagesInput = optionsHost.querySelector<HTMLInputElement>(
                'input[placeholder="1-3, 5"]',
              );
              if (pagesInput !== null) {
                const parsed = this.parsePages(pagesInput.value);
                if (parsed === null) {
                  status.textContent = this.t("printPagesInvalid");
                  return;
                }
                options.pages = parsed;
              }
              this.answer(request, {
                kind: ANSWER.Print,
                printer: selectedName,
                options,
              });
            },
          },
        }),
      ),
      "portal-print-dialog",
    );
    return this.backdrop(dialog, request);
  }

  /* ---------------------------------------------------------------- */
  /* Screen cast                                                       */
  /* ---------------------------------------------------------------- */

  private buildScreenCast(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const multiple = bool(body.multiple);
    const desk = obj(body.desk);
    const rawSources = arr(body.sources).map((item) => obj(item));
    const sourceList: Record<string, unknown>[] = [...rawSources];
    if (bool(body.browserWindows)) {
      for (const window of this.options.domicile.browser.windows ?? []) {
        if (!sourceList.some((source) => source.kind === 3 && str(source.id) === window.id)) {
          sourceList.push({ kind: 3, id: window.id, title: window.title });
        }
      }
    }
    let region: Record<string, unknown> | null = null;
    const selected = new Set<string>();
    const status = h("span", { class: "portal-file-status" });
    const list = h("div", { class: "portal-cast-list" });

    const keyOf = (source: Record<string, unknown>): string => {
      const kind = num(source.kind, 0);
      if (kind === 1) return `monitor:${str(source.name)}`;
      if (kind === 2) return "region";
      return `${kind}:${str(source.id)}`;
    };

    const labelOf = (source: Record<string, unknown>): string => {
      const kind = num(source.kind, 0);
      if (kind === 1) return str(source.description) || str(source.name) || this.t("castMonitor");
      if (kind === 3) return str(source.title) || this.t("castBrowser");
      if (kind === 0) return str(source.title) || str(source.appId) || this.t("castWindow");
      if (kind === 2) return this.t("castRegion");
      return this.t("castUnknown");
    };

    const subOf = (source: Record<string, unknown>): string => {
      const kind = num(source.kind, 0);
      if (kind === 1) {
        const size = pair(source.size);
        return `${str(source.name)}${size[0] > 0 ? ` · ${size[0]}×${size[1]}` : ""}`;
      }
      if (kind === 0) return str(source.appId) || str(source.id);
      if (kind === 3) return this.t("castBrowser");
      if (kind === 2) return this.t("castRegion");
      return "";
    };

    const iconOf = (source: Record<string, unknown>): string => {
      const kind = num(source.kind, 0);
      return kind === 1 ? "monitor" : kind === 3 ? "globe" : kind === 2 ? "layers" : "apps";
    };

    const paint = (): void => {
      replace(
        list,
        ...sourceList.map((source) => {
          const key = keyOf(source);
          return h(
            "button",
            {
              class: `portal-cast-row ${selected.has(key) ? "selected" : ""}`.trim(),
              attrs: { type: "button" },
              on: {
                click: () => {
                  if (!multiple) selected.clear();
                  if (selected.has(key)) selected.delete(key);
                  else selected.add(key);
                  paint();
                },
              },
            },
            h("span", { class: "portal-cast-icon" }, icon(iconOf(source), 18)),
            h(
              "span",
              { class: "portal-pick-copy" },
              h("strong", { text: labelOf(source) }),
              h("span", { class: "portal-pick-sub", text: subOf(source) }),
            ),
            selected.has(key) ? h("span", { class: "portal-cast-check" }, icon("check", 15)) : null,
          );
        }),
      );
    };

    const selectRegion = (): void => {
      if (str(desk.frame) === "") return;
      const overlay = this.regionOverlay(desk, (position, size) => {
        region = { kind: 2, position, size };
        if (!sourceList.some((source) => num(source.kind, 0) === 2)) {
          sourceList.push(region);
        } else {
          const index = sourceList.findIndex((source) => num(source.kind, 0) === 2);
          if (index >= 0) sourceList[index] = region;
        }
        selected.add("region");
        overlay.remove();
        paint();
      });
      dialog.append(overlay);
    };

    const content = h(
      "div",
      { class: "portal-cast" },
      h("p", { class: "portal-body", text: this.t("castBody") }),
      multiple ? h("p", { class: "portal-file-note", text: this.t("castMultiple") }) : null,
      h("div", { class: "portal-cast-body" }, list),
      bool(body.region) && str(desk.frame) !== ""
        ? h(
            "button",
            {
              class: "secondary-button portal-cast-region",
              text: this.t("castRegionAction"),
              attrs: { type: "button" },
              on: { click: selectRegion },
            },
            icon("layers", 15),
          )
        : null,
    );

    const dialog = this.dialog(
      this.t("castTitle"),
      request,
      content,
      this.buttons(
        status,
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("castShare"),
          attrs: { type: "button" },
          on: {
            click: () => {
              if (selected.size === 0) {
                status.textContent = this.t("castNothing");
                return;
              }
              const sources = sourceList.filter((source) => selected.has(keyOf(source)));
              this.answer(request, { kind: ANSWER.ScreenCast, sources });
            },
          },
        }),
      ),
      "portal-cast-dialog",
    );
    paint();
    return this.backdrop(dialog, request);
  }

  private regionOverlay(
    desk: Record<string, unknown>,
    onDone: (position: Pair, size: Pair) => void,
  ): HTMLElement {
    const frame = str(desk.frame);
    const frameWidth = Math.max(1, num(desk.width, 1));
    const frameHeight = Math.max(1, num(desk.height, 1));
    const layout = obj(desk.desk);
    const deskPosition = pair(layout.position);
    const deskSize = pair(layout.size);
    const image = h("img", { class: "portal-region-image", attrs: { src: frame, alt: "", draggable: "false" } }) as HTMLImageElement;
    const box = h("div", { class: "portal-region-box" });
    const stage = h("div", { class: "portal-region-stage" }, image, box);
    let start: { x: number; y: number } | null = null;
    const overlay = h(
      "div",
      { class: "portal-region-overlay" },
      h(
        "div",
        { class: "portal-region-head" },
        h("strong", { text: this.t("castSelectRegion") }),
        h("span", { class: "portal-file-note", text: this.t("castRegionHint") }),
        h(
          "button",
          {
            class: "portal-icon-button",
            attrs: { type: "button", "aria-label": this.t("cancel") },
            on: { click: () => overlay.remove() },
          },
          icon("close", 15),
        ),
      ),
      stage,
    );
    const local = (event: PointerEvent): { x: number; y: number } => {
      const rect = image.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
        y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
      };
    };
    image.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      start = local(event);
      image.setPointerCapture(event.pointerId);
      box.style.display = "block";
      box.style.left = `${start.x}px`;
      box.style.top = `${start.y}px`;
      box.style.width = "0px";
      box.style.height = "0px";
    });
    image.addEventListener("pointermove", (event) => {
      if (start === null) return;
      const point = local(event);
      box.style.left = `${Math.min(start.x, point.x)}px`;
      box.style.top = `${Math.min(start.y, point.y)}px`;
      box.style.width = `${Math.abs(point.x - start.x)}px`;
      box.style.height = `${Math.abs(point.y - start.y)}px`;
    });
    image.addEventListener("pointerup", (event) => {
      if (start === null) return;
      const begin = start;
      start = null;
      const point = local(event);
      const rect = image.getBoundingClientRect();
      const width = Math.abs(point.x - begin.x);
      const height = Math.abs(point.y - begin.y);
      if (rect.width <= 0 || rect.height <= 0 || width < 8 || height < 8) {
        box.style.display = "none";
        return;
      }
      const frameX = (Math.min(begin.x, point.x) / rect.width) * frameWidth;
      const frameY = (Math.min(begin.y, point.y) / rect.height) * frameHeight;
      const pageX = deskPosition[0] + (frameX / frameWidth) * (deskSize[0] || frameWidth);
      const pageY = deskPosition[1] + (frameY / frameHeight) * (deskSize[1] || frameHeight);
      const pageWidth = (width / rect.width) * (deskSize[0] || frameWidth);
      const pageHeight = (height / rect.height) * (deskSize[1] || frameHeight);
      onDone([Math.round(pageX), Math.round(pageY)], [Math.round(pageWidth), Math.round(pageHeight)]);
    });
    return overlay;
  }

  /* ---------------------------------------------------------------- */
  /* Screenshot and color picker                                       */
  /* ---------------------------------------------------------------- */

  private buildScreenshot(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const frame = str(body.frame);
    const frameWidth = Math.max(1, num(body.width, 1));
    const frameHeight = Math.max(1, num(body.height, 1));
    let area: { x: number; y: number; width: number; height: number } = {
      x: 0,
      y: 0,
      width: frameWidth,
      height: frameHeight,
    };
    let copy = false;
    const status = h("span", { class: "portal-file-status" });
    const stage = h("div", { class: "portal-shot-stage" });
    const image = h("img", { class: "portal-shot-image", attrs: { src: frame, alt: "", draggable: "false" } }) as HTMLImageElement;
    const box = h("div", { class: "portal-shot-box" });
    const wrap = h("div", { class: "portal-shot-wrap" }, image, box);
    replace(stage, wrap);

    const paint = (): void => {
      const rect = image.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const scaleX = rect.width / frameWidth;
      const scaleY = rect.height / frameHeight;
      box.style.display = "block";
      box.style.left = `${area.x * scaleX}px`;
      box.style.top = `${area.y * scaleY}px`;
      box.style.width = `${area.width * scaleX}px`;
      box.style.height = `${area.height * scaleY}px`;
      status.textContent = this.t("shotArea", {
        width: Math.round(area.width),
        height: Math.round(area.height),
      });
    };
    image.addEventListener("load", () => paint());
    window.requestAnimationFrame(() => paint());

    let start: { x: number; y: number } | null = null;
    const local = (event: PointerEvent): { x: number; y: number } => {
      const rect = image.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
        y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
      };
    };
    image.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      start = local(event);
      image.setPointerCapture(event.pointerId);
    });
    image.addEventListener("pointermove", (event) => {
      if (start === null) return;
      const point = local(event);
      const rect = image.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const left = Math.min(start.x, point.x);
      const top = Math.min(start.y, point.y);
      area = {
        x: (left / rect.width) * frameWidth,
        y: (top / rect.height) * frameHeight,
        width: (Math.abs(point.x - start.x) / rect.width) * frameWidth,
        height: (Math.abs(point.y - start.y) / rect.height) * frameHeight,
      };
      paint();
    });
    image.addEventListener("pointerup", () => {
      start = null;
      if (area.width < 4 || area.height < 4) {
        area = { x: 0, y: 0, width: frameWidth, height: frameHeight };
        paint();
      }
    });

    const monitors = arr(body.monitors).map((item) => obj(item));
    const windows = arr(body.windows).map((item) => obj(item));
    const copyBox = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    copyBox.addEventListener("change", () => {
      copy = copyBox.checked;
    });

    const toolbar = h(
      "div",
      { class: "portal-shot-toolbar" },
      h(
        "button",
        {
          class: "secondary-button",
          text: this.t("shotFull"),
          attrs: { type: "button" },
          on: {
            click: () => {
              area = { x: 0, y: 0, width: frameWidth, height: frameHeight };
              paint();
            },
          },
        },
      ),
      ...monitors.map((monitor) => {
        const monitorArea = obj(monitor.area);
        const label = str(monitor.description) || str(monitor.name);
        return h(
          "button",
          {
            class: "secondary-button",
            text: label,
            attrs: { type: "button" },
            on: {
              click: () => {
                area = {
                  x: num(monitorArea.x),
                  y: num(monitorArea.y),
                  width: num(monitorArea.width, frameWidth),
                  height: num(monitorArea.height, frameHeight),
                };
                paint();
              },
            },
          },
        );
      }),
    );
    const windowList =
      windows.length === 0
        ? null
        : h(
            "div",
            { class: "portal-shot-windows" },
            h("span", { class: "portal-file-note", text: this.t("shotWindows") }),
            ...windows.map((window) =>
              h(
                "button",
                {
                  class: "secondary-button",
                  text: str(window.title) || this.t("shotWindow"),
                  attrs: { type: "button" },
                  on: {
                    click: () =>
                      this.answer(request, {
                        kind: ANSWER.ScreenshotWindow,
                        id: str(window.id),
                        copy,
                      }),
                  },
                },
              ),
            ),
          );

    const content = h(
      "div",
      { class: "portal-shot" },
      h("p", { class: "portal-body", text: this.t("shotHint") }),
      h("div", { class: "portal-shot-toolbar-wrap" }, toolbar, windowList),
      stage,
    );

    const dialog = this.dialog(
      this.t("shotTitle"),
      request,
      content,
      this.buttons(
        status,
        h("label", { class: "portal-file-choice portal-shot-copy" }, copyBox, h("span", { text: this.t("shotCopy") })),
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
        h("button", {
          class: "primary-button",
          text: this.t("shotTake"),
          attrs: { type: "button" },
          on: {
            click: () =>
              this.answer(request, {
                kind: ANSWER.Screenshot,
                area: {
                  x: Math.round(area.x),
                  y: Math.round(area.y),
                  width: Math.max(1, Math.round(area.width)),
                  height: Math.max(1, Math.round(area.height)),
                },
                copy,
              }),
          },
        }),
      ),
      "portal-shot-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildPickColor(request: PortalRequestLike): HTMLElement {
    const body = obj(request.body);
    const frame = str(body.frame);
    const frameWidth = Math.max(1, num(body.width, 1));
    const frameHeight = Math.max(1, num(body.height, 1));
    const image = h("img", { class: "portal-shot-image", attrs: { src: frame, alt: "", draggable: "false" } }) as HTMLImageElement;
    const stage = h("div", { class: "portal-shot-stage portal-pick-stage" }, image);
    const swatch = h("span", { class: "portal-pick-swatch" });
    const value = h("span", { class: "portal-file-note", text: this.t("pickColor", { value: "—" }) });
    const canvas = document.createElement("canvas");
    canvas.width = frameWidth;
    canvas.height = frameHeight;
    let context: CanvasRenderingContext2D | null = null;
    let sampled = false;
    const sample = (x: number, y: number): void => {
      if (!sampled) {
        try {
          context = canvas.getContext("2d", { willReadFrequently: true });
          context?.drawImage(image, 0, 0, frameWidth, frameHeight);
          sampled = true;
        } catch {
          return;
        }
      }
      if (context === null) return;
      try {
        const pixel = context.getImageData(
          Math.min(frameWidth - 1, Math.max(0, Math.round(x))),
          Math.min(frameHeight - 1, Math.max(0, Math.round(y))),
          1,
          1,
        ).data;
        const color = `#${[pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0]
          .map((channel) => channel.toString(16).padStart(2, "0"))
          .join("")}`;
        swatch.style.background = color;
        value.textContent = this.t("pickColor", { value: color });
      } catch {
        // Cross-origin data URLs are not expected here.
      }
    };
    const local = (event: PointerEvent): { x: number; y: number } => {
      const rect = image.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(rect.width, event.clientX - rect.left)),
        y: Math.max(0, Math.min(rect.height, event.clientY - rect.top)),
      };
    };
    image.addEventListener("pointermove", (event) => {
      const point = local(event);
      const rect = image.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      sample((point.x / rect.width) * frameWidth, (point.y / rect.height) * frameHeight);
    });
    image.addEventListener("pointerdown", (event) => {
      const point = local(event);
      const rect = image.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.answer(request, {
        kind: ANSWER.PickColor,
        at: {
          x: Math.round((point.x / rect.width) * frameWidth),
          y: Math.round((point.y / rect.height) * frameHeight),
        },
      });
    });

    const content = h(
      "div",
      { class: "portal-pick" },
      h("p", { class: "portal-body", text: this.t("pickHint") }),
      stage,
      h("div", { class: "portal-pick-readout" }, swatch, value),
    );
    const dialog = this.dialog(
      this.t("pickTitle"),
      request,
      content,
      this.buttons(
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("cancel"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
      ),
      "portal-shot-dialog portal-pick-dialog",
    );
    return this.backdrop(dialog, request);
  }

  private buildUnknown(request: PortalRequestLike): HTMLElement {
    const content = h(
      "div",
      { class: "portal-access" },
      h("p", { class: "portal-body", text: this.t("unsupported") }),
      h("p", { class: "portal-file-note", text: request.wireKind ?? "" }),
    );
    const dialog = this.dialog(
      this.t("unknownTitle"),
      request,
      content,
      this.buttons(
        h("span", { class: "portal-buttons-spacer" }),
        h("button", {
          class: "secondary-button",
          text: this.t("refused"),
          attrs: { type: "button" },
          on: { click: () => this.cancel(request) },
        }),
      ),
      "portal-access-dialog",
    );
    return this.backdrop(dialog, request);
  }
}

const deviceDisabled = (
  devices: Record<string, unknown>,
  key: "keyboard" | "pointer" | "touchscreen",
): boolean => !bool(devices[key]);
