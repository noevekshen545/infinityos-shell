import { copyText } from "./clipboard";
import { resultOr, type DomicileLike } from "./core";
import { h, icon, replace } from "./dom";
import "./files-app.css";

type Lang = "ru" | "en";

type DirEntryLike = { name: string; fileType: number };
type StatLike = { fileType?: number; size?: number; modifiedMs?: number };

type Entry = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modifiedMs: number | undefined;
};

type AppOption = {
  key: string;
  name: string;
  command: readonly string[];
  iconUrl?: string;
  mimeTypes?: readonly string[];
  desktopId?: string;
};

type Options = {
  domicile: DomicileLike;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify: (message: string) => void;
  confirm: (options: {
    title: string;
    message: string;
    detail?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
  }) => Promise<boolean>;
  close: () => void;
  launch?: (argv: readonly string[]) => void;
  openWindows?: (path: string) => void;
  openFile?: (path: string) => void;
  /** Open several selected files at once (the shell turns audio into a queue). */
  openFiles?: (paths: readonly string[]) => void;
  /** Let the shell route Media/Books/ZIM choices to their native pages. */
  openWith?: (app: AppOption, path: string) => boolean;
  apps?: () => readonly AppOption[];
  /** Called after a filesystem mutation so the desktop icon layer can refresh. */
  onChanged?: () => void;
};

type TabState = {
  path: string;
  history: string[];
  index: number;
};

type FileOperation = {
  id: number;
  kind: "copy" | "move";
  sources: string[];
  target: string;
  done: number;
  failed: number;
  skipped: number;
  state: "queued" | "running" | "done" | "cancelled";
  cancel: boolean;
  sizes: number[];
  doneBytes: number;
  totalBytes: number;
  startedAt: number;
  current: string;
  currentIndex: number;
  /** Completed bytes before the current file. */
  baseBytes: number;
  pid: number;
  paused: boolean;
  /** rsync --bwlimit value in KB/s; 0 means unlimited. */
  speedLimit: number;
  rate: number;
  conflictAll: "" | ConflictAction;
};

type ConflictAction = "replace" | "skip" | "rename" | "cancel";

type ServerEntry = {
  id: string;
  name: string;
  protocol: "smb" | "ftp" | "sftp" | "dav" | "nfs";
  host: string;
  port: string;
  path: string;
  username: string;
  anonymous: boolean;
  /** True when a password is kept for this server. */
  hasPassword: boolean;
  /** fallback password (base64) when secret-tool is unavailable */
  password?: string;
};

type MountInfo = {
  name: string;
  label: string;
  mountpoint: string;
  fstype: string;
  size: string;
  removable: boolean;
};

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    title: "Файлы",
    home: "Домой",
    desktop: "Рабочий стол",
    documents: "Документы",
    downloads: "Загрузки",
    pictures: "Изображения",
    music: "Музыка",
    videos: "Видео",
    root: "Корень",
    search: "Поиск…",
    newFolder: "Новая папка",
    newFile: "Новый файл",
    rename: "Переименовать",
    delete: "Удалить",
    moveToTrash: "Переместить в корзину",
    deletePermanent: "Удалить навсегда",
    trash: "Корзина",
    emptyTrash: "Очистить корзину",
    copy: "Копировать",
    cut: "Вырезать",
    paste: "Вставить",
    pasteHere: "Вставить сюда",
    selectAll: "Выбрать всё",
    open: "Открыть",
    openAll: "Открыть все",
    openWith: "Открыть с помощью…",
    openWithTitle: "Открыть с помощью",
    searchPrograms: "Поиск программы",
    alwaysOpen: "Всегда открывать .{ext} этой программой",
    defaultRemembered: "По умолчанию: {app}",
    sortBy: "Сортировка",
    sortName: "По имени",
    sortSize: "По размеру",
    sortModified: "По дате",
    sortAsc: "По возрастанию",
    sortDesc: "По убыванию",
    zoomHint: "Масштаб иконок: {percent}%",
    noApps: "Нет приложений для открытия файла",
    extractHere: "Извлечь здесь",
    extractFailed: "Не удалось извлечь архив",
    archivePassword: "Пароль архива",
    archivePasswordPrompt: "Архив зашифрован. Введите пароль (необязательно).",
    checksum: "Контрольная сумма…",
    checksumTitle: "SHA-256",
    checksumFailed: "Не удалось прочитать файл",
    compress: "Создать архив…",
    compressPrompt: "Имя архива",
    compressFailed: "Не удалось создать архив",
    compressFormatFallback: "Формат не указан — создан {name}",
    restore: "Восстановить",
    restoreFailed: "Не удалось восстановить",
    properties: "Свойства",
    copyPath: "Копировать путь",
    openTerminal: "Открыть терминал",
    refresh: "Обновить",
    up: "Вверх",
    back: "Назад",
    forward: "Вперёд",
    name: "Имя",
    size: "Размер",
    modified: "Изменён",
    empty: "Папка пуста",
    deleteConfirm: "Удалить «{name}»?",
    deleteMessage: "Файл или папка будут удалены без возможности восстановления.",
    trashConfirm: "Переместить «{name}» в корзину?",
    trashManyConfirm: "Переместить элементов в корзину: {count}?",
    deleteManyConfirm: "Удалить элементов навсегда: {count}?",
    trashMessage: "Файл можно восстановить из корзины.",
    emptyTrashConfirm: "Очистить корзину?",
    emptyTrashMessage: "Все файлы в корзине будут удалены без возможности восстановления.",
    newFolderPrompt: "Имя новой папки",
    newFilePrompt: "Имя нового файла",
    renamePrompt: "Новое имя",
    create: "Создать",
    save: "Сохранить",
    cancel: "Отмена",
    error: "Ошибка",
    items: "Элементов: {count}",
    selected: "Выбрано: {count}",
    preview: "Предпросмотр",
    noPreview: "Нет предпросмотра",
    loading: "Загрузка…",
    hidden: "Скрытые",
    nameRequired: "Имя не может быть пустым",
    createFailed: "Не удалось создать папку",
    createFileFailed: "Не удалось создать файл",
    renameFailed: "Не удалось переименовать",
    runWindows: "Запустить приложение",
    batchRename: "Пакетное переименование",
    batchRenamePrompt: "Шаблон: {name} — исходное имя, {n} — номер",
    batchRenameFailed: "Не удалось переименовать часть файлов",
    deleteFailed: "Не удалось удалить",
    trashFailed: "Не удалось переместить в корзину",
    pasteFailed: "Не удалось вставить",
    copied: "Скопировано",
    cutDone: "Перемещено",
    folder: "Папка",
    file: "Файл",
    path: "Путь",
    type: "Тип",
    view: "Вид",
    tabs: "Вкладки",
    newTab: "Новая вкладка",
    closeTab: "Закрыть вкладку",
    operations: "Операции с файлами",
    copying: "Копирование: {name}",
    moving: "Перемещение: {name}",
    operationProgress: "{done} / {total}",
    operationDone: "Готово",
    operationCancelled: "Отменено",
    operationFailed: "Ошибка: {name}",
    clearFinished: "Очистить завершённые",
    cancelOperation: "Отменить",
    favorites: "Избранное",
    recent: "Недавние",
    disks: "Диски",
    mount: "Смонтировать",
    unmount: "Размонтировать",
    mountFailed: "Не удалось смонтировать диск",
    connectServer: "Подключить сервер…",
    serverPrompt: "Адрес сервера (smb://, ftp://, ssh://)",
    serverFailed: "Не удалось подключиться к серверу",
    addFavorite: "Добавить в избранное",
    removeFavorite: "Убрать из избранного",
    searchContent: "Искать в содержимом",
    searchContentHint: "Поиск по тексту файлов в текущей папке",
    moveConfirm: "Переместить элементов: {count}?",
    moveTitle: "Перемещение",
    moveMessage: "Файлы будут перемещены в «{target}».",
    dropCopyHint: "Ctrl — копировать",
    operationEmpty: "Нет активных операций",
    pasteQueued: "Добавлено в очередь: {count}",
    permissions: "Права и владелец",
    sendToDesktop: "Отправить на рабочий стол",
    sentToDesktop: "Скопировано на рабочий стол: {count}",
    shortcut: "Ctrl+L — путь, Enter — открыть, Delete — удалить, F2 — переименовать",
    dualPane: "Две панели",
    singlePane: "Одна панель",
    secondPane: "Вторая панель",
    more: "Ещё",
    previewPanel: "Панель предпросмотра",
    sidebarPanel: "Боковая панель",
    hideSidebar: "Скрыть боковую панель",
    showSidebar: "Показать боковую панель",
    collapseSidebar: "Свернуть боковую панель",
    expandSidebar: "Развернуть боковую панель",
    gridView: "Режим сетки",
    conflictTitle: "Файл уже существует",
    conflictMessage: "В папке назначения уже есть «{name}».",
    replace: "Заменить",
    skip: "Пропустить",
    renameConflict: "Переименовать",
    applyAll: "Применить ко всем",
    pause: "Пауза",
    resume: "Продолжить",
    paused: "Пауза",
    speed: "Скорость",
    unlimited: "Без лимита",
    speedLimit: "Лимит скорости",
    speedValue: "{value} КБ/с",
    speedMB: "{value} МБ/с",
    networkTitle: "Сетевые серверы",
    addServer: "Добавить сервер",
    editServer: "Изменить",
    deleteServer: "Удалить",
    openServer: "Подключить",
    serverName: "Название",
    protocol: "Протокол",
    host: "Сервер",
    port: "Порт (необязательно)",
    share: "Папка или ресурс",
    username: "Пользователь",
    password: "Пароль",
    anonymous: "Анонимный вход",
    remember: "Запомнить пароль",
    saveServer: "Сохранить",
    serverSaved: "Сервер сохранён",
    serverDeleted: "Сервер удалён",
    serverPasswordHint: "Пароль хранится в системном хранилище, если доступен secret-tool.",
    serverPasswordFallback: "secret-tool недоступен: пароль будет сохранён в профиле пользователя.",
    noServers: "Сохранённых серверов пока нет.",
    connecting: "Подключение…",
    connected: "Сервер подключён",
    disconnect: "Отключить",
    serverFields: "Заполните адрес сервера и имя пользователя.",
    serverOpening: "Открываю сетевую папку…",
  },
  en: {
    title: "Files",
    home: "Home",
    desktop: "Desktop",
    documents: "Documents",
    downloads: "Downloads",
    pictures: "Pictures",
    music: "Music",
    videos: "Videos",
    root: "Root",
    search: "Search…",
    newFolder: "New folder",
    newFile: "New file",
    rename: "Rename",
    delete: "Delete",
    moveToTrash: "Move to Trash",
    deletePermanent: "Delete permanently",
    trash: "Trash",
    emptyTrash: "Empty Trash",
    copy: "Copy",
    cut: "Cut",
    paste: "Paste",
    pasteHere: "Paste here",
    selectAll: "Select all",
    open: "Open",
    openAll: "Open all",
    openWith: "Open with…",
    openWithTitle: "Open with",
    searchPrograms: "Search applications",
    alwaysOpen: "Always open .{ext} with this application",
    defaultRemembered: "Default: {app}",
    sortBy: "Sort by",
    sortName: "Name",
    sortSize: "Size",
    sortModified: "Date",
    sortAsc: "Ascending",
    sortDesc: "Descending",
    zoomHint: "Icon zoom: {percent}%",
    noApps: "No applications can open the file",
    extractHere: "Extract here",
    extractFailed: "Could not extract the archive",
    archivePassword: "Archive password",
    archivePasswordPrompt: "The archive is encrypted. Enter the password (optional).",
    checksum: "Checksum…",
    checksumTitle: "SHA-256",
    checksumFailed: "Could not read the file",
    compress: "Create archive…",
    compressPrompt: "Archive name",
    compressFailed: "Could not create the archive",
    compressFormatFallback: "No format selected — created {name}",
    restore: "Restore",
    restoreFailed: "Could not restore",
    properties: "Properties",
    copyPath: "Copy path",
    openTerminal: "Open terminal",
    refresh: "Refresh",
    up: "Up",
    back: "Back",
    forward: "Forward",
    name: "Name",
    size: "Size",
    modified: "Modified",
    empty: "Folder is empty",
    deleteConfirm: "Delete “{name}”?",
    deleteMessage: "The file or folder will be permanently deleted.",
    trashConfirm: "Move “{name}” to Trash?",
    trashManyConfirm: "Move {count} items to Trash?",
    deleteManyConfirm: "Permanently delete {count} items?",
    trashMessage: "The file can be restored from Trash.",
    emptyTrashConfirm: "Empty Trash?",
    emptyTrashMessage: "Every file in Trash will be permanently deleted.",
    newFolderPrompt: "New folder name",
    newFilePrompt: "New file name",
    renamePrompt: "New name",
    create: "Create",
    save: "Save",
    cancel: "Cancel",
    error: "Error",
    items: "Items: {count}",
    selected: "Selected: {count}",
    preview: "Preview",
    noPreview: "No preview",
    loading: "Loading…",
    hidden: "Hidden",
    nameRequired: "The name cannot be empty",
    createFailed: "Could not create the folder",
    createFileFailed: "Could not create the file",
    renameFailed: "Could not rename",
    runWindows: "Run application",
    batchRename: "Batch rename",
    batchRenamePrompt: "Pattern: {name} for the original name, {n} for the number",
    batchRenameFailed: "Some files could not be renamed",
    deleteFailed: "Could not delete",
    trashFailed: "Could not move to Trash",
    pasteFailed: "Could not paste",
    copied: "Copied",
    cutDone: "Moved",
    folder: "Folder",
    file: "File",
    path: "Path",
    type: "Type",
    view: "View",
    tabs: "Tabs",
    newTab: "New tab",
    closeTab: "Close tab",
    operations: "File operations",
    copying: "Copying: {name}",
    moving: "Moving: {name}",
    operationProgress: "{done} / {total}",
    operationDone: "Done",
    operationCancelled: "Cancelled",
    operationFailed: "Failed: {name}",
    clearFinished: "Clear finished",
    cancelOperation: "Cancel",
    favorites: "Favorites",
    recent: "Recent",
    disks: "Disks",
    mount: "Mount",
    unmount: "Unmount",
    mountFailed: "Could not mount the disk",
    connectServer: "Connect to server…",
    serverPrompt: "Server address (smb://, ftp://, ssh://)",
    serverFailed: "Could not connect to the server",
    addFavorite: "Add to favorites",
    removeFavorite: "Remove from favorites",
    searchContent: "Search contents",
    searchContentHint: "Search inside text files in the current folder",
    moveConfirm: "Move {count} items?",
    moveTitle: "Move",
    moveMessage: "The files will be moved to “{target}”.",
    dropCopyHint: "Hold Ctrl to copy",
    operationEmpty: "No active operations",
    pasteQueued: "Queued {count} item(s)",
    permissions: "Permissions and owner",
    sendToDesktop: "Send to desktop",
    sentToDesktop: "Copied to Desktop: {count}",
    shortcut: "Ctrl+L — path, Enter — open, Delete — delete, F2 — rename",
    dualPane: "Dual pane",
    singlePane: "Single pane",
    secondPane: "Second pane",
    more: "More",
    previewPanel: "Preview panel",
    sidebarPanel: "Sidebar",
    hideSidebar: "Hide sidebar",
    showSidebar: "Show sidebar",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    gridView: "Grid view",
    conflictTitle: "The file already exists",
    conflictMessage: "The destination already contains “{name}”.",
    replace: "Replace",
    skip: "Skip",
    renameConflict: "Rename",
    applyAll: "Apply to all",
    pause: "Pause",
    resume: "Resume",
    paused: "Paused",
    speed: "Speed",
    unlimited: "Unlimited",
    speedLimit: "Speed limit",
    speedValue: "{value} KB/s",
    speedMB: "{value} MB/s",
    networkTitle: "Network servers",
    addServer: "Add server",
    editServer: "Edit",
    deleteServer: "Delete",
    openServer: "Connect",
    serverName: "Name",
    protocol: "Protocol",
    host: "Server",
    port: "Port (optional)",
    share: "Folder or share",
    username: "User",
    password: "Password",
    anonymous: "Anonymous login",
    remember: "Remember password",
    saveServer: "Save",
    serverSaved: "Server saved",
    serverDeleted: "Server deleted",
    serverPasswordHint: "The password is kept in the system keyring when secret-tool is available.",
    serverPasswordFallback: "secret-tool is unavailable: the password will be kept in the user profile.",
    noServers: "No saved servers yet.",
    connecting: "Connecting…",
    connected: "Server connected",
    disconnect: "Disconnect",
    serverFields: "Fill in the server address and user name.",
    serverOpening: "Opening the network folder…",
  },
};

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;
const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));
const encodeBase64 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const decodeBase64 = (value: string): string => {
  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
};
const FILES_MIME = "application/x-infinity-files";
const DESKTOP_MIME = "application/x-infinity-desktop-files";
const hasFileDrag = (data: DataTransfer | null): boolean =>
  data !== null && (data.types.includes(FILES_MIME) || data.types.includes(DESKTOP_MIME));
const join = (base: string, name: string): string =>
  base === "/" ? `/${name}` : `${base.replace(/\/+$/, "")}/${name}`;
const parent = (path: string): string => {
  if (path === "/") return "/";
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index <= 0 ? "/" : trimmed.slice(0, index);
};
const baseName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() ?? path;

const WINDOWS_FILE = /\.(exe|msi|lnk|bat|cmd|com|reg)$/i;

const formatSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const formatDate = (value: number | undefined): string => {
  if (value === undefined) return "—";
  return new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const isTextName = (name: string): boolean =>
  /\.(txt|md|markdown|json|js|mjs|ts|tsx|jsx|css|html|xml|yml|yaml|toml|ini|conf|sh|zsh|py|lua|rs|c|h|cpp|hpp|log|csv|svg)$/i.test(
    name,
  );

const isImageName = (name: string): boolean => /\.(png|jpe?g|gif|webp|bmp|ico)$/i.test(name);
const isPdfName = (name: string): boolean => /\.pdf$/i.test(name);

const isArchiveName = (name: string): boolean =>
  /\.(zip|7z|rar|tar|tar\.gz|tgz|tar\.xz|txz|tar\.zst|tar\.bz2|tbz2|gz|xz|zst|bz2)$/i.test(name);

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
};

const archiveName = (name: string): string =>
  name.replace(/\.(zip|7z|rar|tar\.gz|tgz|tar\.xz|txz|tar\.zst|tar\.bz2|tbz2|tar|gz|xz|zst|bz2)$/i, "") || name;

export class FilesApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private readonly list: HTMLElement;
  private readonly crumbs: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly status: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly pathInput: HTMLInputElement;
  private readonly tabBar: HTMLElement;
  private readonly favoritesEl: HTMLElement;
  private readonly recentEl: HTMLElement;
  private readonly mountsEl: HTMLElement;
  private readonly operationsPanel: HTMLElement;
  private readonly operationsList: HTMLElement;
  private readonly speedSelect: HTMLSelectElement;
  private readonly text: any;
  private home = "/home/infinity";
  private current = "";
  private navToken = 0;
  private dualNavToken = 0;
  private entries: Entry[] = [];
  private selected: Entry | null = null;
  private selection = new Set<string>();
  private anchorPath: string | null = null;
  private history: string[] = [];
  private historyIndex = -1;
  private tabs: TabState[] = [];
  private activeTab = 0;
  private query = "";
  private showHidden = false;
  private sort: "name" | "size" | "modified" = "name";
  private sortAsc = true;
  private view: "list" | "grid" = "list";
  private iconZoom = 1;
  private defaultApps: Record<string, string> = {};
  private zoomNoticeTimer: number | null = null;
  private clipboard: { paths: string[]; cut: boolean } | null = null;
  private previewUrl: string | null = null;
  private previewToken = 0;
  private searchResults: Entry[] | null = null;
  private searchMatched = 0;
  private searchToken = 0;
  private searchTimer: number | null = null;
  private searchContent = false;
  private hasGio = true;
  private trashDir = "/home/infinity/.local/share/Trash/files";
  private favorites: string[] = [];
  private recent: string[] = [];
  private mounts: MountInfo[] = [];
  private operations: FileOperation[] = [];
  private operationBusy = false;
  private operationSeq = 0;
  private operationsOpen = false;
  private previewOpen = false;
  private sidebarOpen = true;
  private sidebarCollapsed = false;
  private dual = false;
  private dualPath = "";
  private dualEntries: Entry[] = [];
  private dualSelection = new Set<string>();
  private dualSelected: Entry | null = null;
  private dualAnchor: string | null = null;
  private dualHistory: string[] = [];
  private dualHistoryIndex = -1;
  private dualList!: HTMLElement;
  private dualCrumbs!: HTMLElement;
  private dualStatus!: HTMLElement;
  private dualPathInput!: HTMLInputElement;
  private dualPane!: HTMLElement;
  private activePane: 1 | 2 = 1;
  private menuCloser: ((event: PointerEvent) => void) | null = null;
  private speedLimit = 0;
  private servers: ServerEntry[] = [];
  private readonly serverPasswords = new Map<string, string>();
  private secretTool: boolean | undefined;

  /**
   * Release everything the window owns: the preview blob URL, pending search,
   * context menu/modal overlays and the app DOM.  The WM calls this from
   * onClose before the close animation removes the window element.
   */
  close(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (this.zoomNoticeTimer !== null) {
      window.clearTimeout(this.zoomNoticeTimer);
      this.zoomNoticeTimer = null;
    }
    this.searchToken += 1;
    this.navToken += 1;
    this.dualNavToken += 1;
    this.previewToken += 1;
    for (const operation of this.operations) {
      if (operation.state === "queued" || operation.state === "running") {
        operation.cancel = true;
      }
    }
    this.closeMenus();
    document.querySelectorAll(".files-modal").forEach((node) => node.remove());
    if (this.previewUrl !== null) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    this.root.replaceChildren();
  }

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    this.root = h("div", { class: "files-app" });
    try {
      // Hidden by default; only an explicit saved opt-in opens the panel.
      this.previewOpen = localStorage.getItem("infinityos.domicile.files.preview") === "1";
      this.sidebarOpen = localStorage.getItem("infinityos.domicile.files.sidebar") !== "0";
      this.sidebarCollapsed = localStorage.getItem("infinityos.domicile.files.sidebarCollapsed") === "1";
      if (this.sidebarCollapsed) this.sidebarOpen = true;
      this.dual = localStorage.getItem("infinityos.domicile.files.dual") === "1";
      const savedView = localStorage.getItem("infinityos.domicile.files.view");
      if (savedView === "grid" || savedView === "list") this.view = savedView;
      const savedZoom = Number(localStorage.getItem("infinityos.domicile.files.iconZoom"));
      if (Number.isFinite(savedZoom) && savedZoom > 0) {
        this.iconZoom = Math.min(1.8, Math.max(0.7, savedZoom));
      }
      const savedDefaults = JSON.parse(
        localStorage.getItem("infinityos.domicile.files.defaults") ?? "{}",
      ) as unknown;
      if (savedDefaults !== null && typeof savedDefaults === "object") {
        for (const [ext, key] of Object.entries(savedDefaults as Record<string, unknown>)) {
          if (typeof key === "string" && ext.startsWith(".")) this.defaultApps[ext] = key;
        }
      }
    } catch {
      // Storage is optional.
    }
    this.root.classList.toggle("preview-hidden", !this.previewOpen);
    this.root.classList.toggle("sidebar-hidden", !this.sidebarOpen);
    this.root.classList.toggle("sidebar-collapsed", this.sidebarCollapsed);
    this.root.classList.toggle("dual-pane", this.dual);
    this.list = h("div", {
      class: "files-list",
      attrs: { tabindex: "0", role: "listbox", "aria-multiselectable": "true" },
    });
    this.bindIconZoom(this.list);
    this.crumbs = h("div", { class: "files-crumbs" });
    this.preview = h("aside", { class: "files-preview" });
    this.status = h("footer", { class: "files-status" });
    this.tabBar = h("div", { class: "files-tabs" });
    this.favoritesEl = h("div", { class: "files-side-section" });
    this.recentEl = h("div", { class: "files-side-section" });
    this.mountsEl = h("div", { class: "files-side-section" });
    this.operationsList = h("div", { class: "files-operations-list" });
    this.speedSelect = h("select", {
      class: "files-op-speed",
      attrs: { title: this.text.speedLimit, "aria-label": this.text.speedLimit },
    }) as HTMLSelectElement;
    for (const value of [0, 64, 256, 1024, 5120, 10240, 51200]) {
      const label =
        value === 0
          ? this.text.unlimited
          : value >= 1024
            ? this.text.speedMB.replace("{value}", String(value / 1024))
            : this.text.speedValue.replace("{value}", String(value));
      this.speedSelect.append(h("option", { text: label, attrs: { value: String(value) } }));
    }
    this.speedSelect.value = String(this.speedLimit);
    this.speedSelect.addEventListener("change", () => {
      this.speedLimit = Number(this.speedSelect.value) || 0;
      try {
        localStorage.setItem("infinityos.domicile.files.speedLimit", String(this.speedLimit));
      } catch {
        // Storage is optional.
      }
      for (const operation of this.operations) {
        if (operation.state === "queued") operation.speedLimit = this.speedLimit;
      }
    });
    this.operationsPanel = h("section", { class: "files-operations" });
    this.operationsPanel.append(
      h(
        "div",
        { class: "files-operations-head" },
        h("b", { text: this.text.operations }),
        h("span", { class: "files-op-speed-wrap" }, h("span", { text: this.text.speed }), this.speedSelect),
        h(
          "button",
          {
            class: "files-op-close",
            attrs: { type: "button", "aria-label": this.text.cancel, title: this.text.cancel },
            on: {
              click: () => {
                this.operationsOpen = false;
                this.renderOperations();
              },
            },
          },
          icon("close", 12),
        ),
      ),
      this.operationsList,
    );
    this.loadStoredLists();
    this.loadServers();
    try {
      const stored = Number(localStorage.getItem("infinityos.domicile.files.speedLimit") ?? "0");
      this.speedLimit = Number.isFinite(stored) && stored > 0 ? Math.round(stored) : 0;
    } catch {
      this.speedLimit = 0;
    }
    this.speedSelect.value = String(this.speedLimit);
    this.search = h("input", {
      class: "files-search",
      attrs: { type: "search", placeholder: this.text.search, spellcheck: "false" },
    }) as HTMLInputElement;
    this.pathInput = h("input", {
      class: "files-path-input",
      attrs: { type: "text", spellcheck: "false" },
    }) as HTMLInputElement;
    this.search.addEventListener("input", () => {
      this.query = this.search.value.trim().toLowerCase();
      if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => void this.runSearch(), 220);
    });
    this.pathInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.go(this.pathInput.value.trim() || this.home);
      }
    });
    this.build();
    this.applyIconZoom();
  }

  element(): HTMLElement {
    return this.root;
  }

  async open(path?: string): Promise<void> {
    this.home = (await this.options.run(["sh", "-c", 'printf %s "$HOME"'])).trim() || this.home;
    this.trashDir = join(this.home, ".local/share/Trash/files");
    this.hasGio = (await this.options.run(["sh", "-c", "command -v gio >/dev/null 2>&1 && echo yes || echo no"])).trim() === "yes";
    const start = path ?? this.home;
    this.tabs = [{ path: start, history: [], index: -1 }];
    this.activeTab = 0;
    await this.go(start);
    if (this.dual && this.dualPath === "") await this.goDual(start);
    this.renderTabs();
    void this.loadMounts();
  }

  private loadStoredLists(): void {
    try {
      const favorites = JSON.parse(localStorage.getItem("infinityos.domicile.files.favorites") ?? "[]") as unknown;
      if (Array.isArray(favorites)) {
        this.favorites = favorites.filter((value): value is string => typeof value === "string");
      }
      const recent = JSON.parse(localStorage.getItem("infinityos.domicile.files.recent") ?? "[]") as unknown;
      if (Array.isArray(recent)) {
        this.recent = recent.filter((value): value is string => typeof value === "string");
      }
    } catch {
      // Local storage is optional in previews.
    }
  }

  private saveLists(): void {
    try {
      localStorage.setItem("infinityos.domicile.files.favorites", JSON.stringify(this.favorites));
      localStorage.setItem("infinityos.domicile.files.recent", JSON.stringify(this.recent));
    } catch {
      // Ignore quota or disabled storage.
    }
  }

  private build(): void {
    const back = this.toolButton("chevronLeft", this.text.back, () => this.back());
    const forward = this.toolButton("chevronRight", this.text.forward, () => this.forward());
    const up = this.toolButton("arrowUp", this.text.up, () => this.go(parent(this.current)));
    const home = this.toolButton("home", this.text.home, () => this.go(this.home));
    const newFolder = this.toolButton("plus", this.text.newFolder, () => this.createFolder());
    const paste = this.toolButton("paste", this.text.paste, () => this.paste());
    const more = this.toolButton("more", this.text.more, () => this.showOverflowMenu(more));
    more.classList.add("files-more-toggle");
    const toolbar = h(
      "header",
      { class: "files-toolbar" },
      back,
      forward,
      up,
      home,
      this.pathInput,
      this.search,
      newFolder,
      paste,
      more,
    );
    const section = (
      title: string,
      body: HTMLElement,
      action?: HTMLElement,
    ): HTMLElement =>
      h(
        "div",
        { class: "files-side-block" },
        h(
          "div",
          { class: "files-side-head" },
          h("span", { class: "files-side-title", text: title }),
          action ?? null,
        ),
        body,
      );
    const disksAction = h(
      "button",
      {
        class: "files-side-action",
        attrs: { type: "button", title: this.text.refresh },
        on: { click: () => void this.loadMounts() },
      },
      icon("refresh", 12),
    );
    const serverAction = h(
      "button",
      {
        class: "files-side-action",
        attrs: { type: "button", title: this.text.networkTitle },
        on: { click: () => this.showServers() },
      },
      icon("globe", 12),
    );
    const sidebarToggle = h(
      "button",
      {
        class: "files-sidebar-toggle",
        attrs: {
          type: "button",
          title: this.sidebarCollapsed ? this.text.expandSidebar : this.text.collapseSidebar,
          "aria-label": this.sidebarCollapsed ? this.text.expandSidebar : this.text.collapseSidebar,
        },
        on: { click: () => this.toggleSidebarCollapsed() },
      },
      icon(this.sidebarCollapsed ? "chevronRight" : "chevronLeft", 14),
    );
    const sidebar = h(
      "aside",
      { class: "files-sidebar" },
      h(
        "div",
        { class: "files-sidebar-title" },
        h("span", { class: "files-sidebar-title-text", text: this.text.title }),
        sidebarToggle,
      ),
      this.place("home", this.text.home),
      this.place("desktop", this.text.desktop),
      this.place("documents", this.text.documents),
      this.place("downloads", this.text.downloads),
      this.place("pictures", this.text.pictures),
      this.place("music", this.text.music),
      this.place("videos", this.text.videos),
      this.place("trash", this.text.trash),
      this.place("root", this.text.root),
      section(this.text.favorites, this.favoritesEl),
      section(this.text.recent, this.recentEl),
      section(this.text.disks, this.mountsEl, h("span", { class: "files-side-actions" }, disksAction, serverAction)),
    );
    this.dualList = h("div", {
      class: "files-list",
      attrs: { tabindex: "0", role: "listbox", "aria-multiselectable": "true" },
    });
    this.bindIconZoom(this.dualList);
    this.dualCrumbs = h("div", { class: "files-crumbs" });
    this.dualStatus = h("footer", { class: "files-status" });
    this.dualPathInput = h("input", {
      class: "files-path-input files-dual-path",
      attrs: { type: "text", spellcheck: "false", placeholder: this.text.secondPane },
    }) as HTMLInputElement;
    this.dualPathInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.goDual(this.dualPathInput.value.trim() || this.home);
      }
    });
    const dualUp = this.toolButton("arrowUp", this.text.up, () => void this.goDual(parent(this.dualPath)));
    const dualRefresh = this.toolButton("refresh", this.text.refresh, () => void this.goDual(this.dualPath || this.home));
    this.dualPane = h(
      "div",
      { class: "files-pane files-pane-secondary" },
      h(
        "div",
        { class: "files-dual-bar" },
        h("span", { class: "files-dual-title", text: this.text.secondPane }),
        dualUp,
        dualRefresh,
        this.dualPathInput,
      ),
      this.dualCrumbs,
      h(
        "section",
        { class: "files-main" },
        h(
          "div",
          { class: "files-head" },
          h("button", { class: "files-head-cell name", text: this.text.name, on: { click: () => this.toggleDualSort("name") } }),
          h("button", { class: "files-head-cell size", text: this.text.size, on: { click: () => this.toggleDualSort("size") } }),
          h("button", { class: "files-head-cell modified", text: this.text.modified, on: { click: () => this.toggleDualSort("modified") } }),
        ),
        this.dualList,
      ),
      this.dualStatus,
    );
    const primaryPane = h(
      "div",
      { class: "files-pane files-pane-primary" },
      h(
        "section",
        { class: "files-main" },
        h(
          "div",
          { class: "files-head" },
          h("button", { class: "files-head-cell name", text: this.text.name, on: { click: () => this.toggleSort("name") } }),
          h("button", { class: "files-head-cell size", text: this.text.size, on: { click: () => this.toggleSort("size") } }),
          h("button", { class: "files-head-cell modified", text: this.text.modified, on: { click: () => this.toggleSort("modified") } }),
        ),
        this.list,
      ),
    );
    const body = h(
      "div",
      { class: "files-body" },
      h("div", { class: "files-panes" }, primaryPane, this.dualPane),
      this.preview,
    );
    primaryPane.addEventListener("pointerdown", () => {
      this.activePane = 1;
    });
    this.dualPane.addEventListener("pointerdown", () => {
      this.activePane = 2;
    });
    this.root.append(
      sidebar,
      h("main", { class: "files-main-column" }, toolbar, this.tabBar, this.crumbs, body, this.status),
      this.operationsPanel,
    );
    this.renderTabs();
    this.renderFavorites();
    this.renderRecent();
    this.renderMounts();
    this.renderOperations();
    const dropZone = (element: HTMLElement, target: () => string): void => {
      element.addEventListener("dragover", (event) => {
        if (!hasFileDrag(event.dataTransfer)) return;
        event.preventDefault();
        if (event.dataTransfer !== null) event.dataTransfer.dropEffect = event.ctrlKey ? "copy" : "move";
        element.classList.add("drop-target");
      });
      element.addEventListener("dragleave", () => element.classList.remove("drop-target"));
      element.addEventListener("drop", (event) => {
        element.classList.remove("drop-target");
        const paths = this.draggedPaths(event);
        if (paths.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        void this.transfer(paths, target(), event.ctrlKey);
      });
    };
    dropZone(this.list, () => this.current);
    dropZone(this.dualList, () => this.dualPath);
    this.list.addEventListener("pointerdown", () => {
      this.activePane = 1;
    });
    this.dualList.addEventListener("pointerdown", () => {
      this.activePane = 2;
    });
    this.dualList.addEventListener("contextmenu", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".files-row, .files-card") !== null) return;
      event.preventDefault();
      this.dualSelection.clear();
      this.dualSelected = null;
      this.renderDualList();
      this.dualEmptyMenu(event as MouseEvent);
    });
    this.dualList.addEventListener("click", (event) => {
      if (event.target !== this.dualList) return;
      this.dualSelection.clear();
      this.dualSelected = null;
      this.renderDualList();
    });
    for (const button of sidebar.querySelectorAll<HTMLElement>(".files-place")) {
      dropZone(button, () => this.placePath(button.dataset.place ?? "home"));
    }
    this.operationsPanel.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const action = target.closest<HTMLElement>("[data-operation-action]");
      if (action === null) return;
      const id = Number(action.dataset.operationId ?? "0");
      if (action.dataset.operationAction === "cancel") {
        const operation = this.operations.find((item) => item.id === id);
        if (operation !== undefined) {
          operation.cancel = true;
          this.renderOperations();
        }
      } else if (action.dataset.operationAction === "pause") {
        const operation = this.operations.find((item) => item.id === id);
        if (operation !== undefined) {
          operation.paused = !operation.paused;
          if (operation.pid > 0) {
            void this.signalPid(operation.pid, operation.paused ? "STOP" : "CONT");
          }
          this.renderOperations();
        }
      } else if (action.dataset.operationAction === "dismiss") {
        this.operations = this.operations.filter((item) => item.id !== id || item.state === "running");
        this.renderOperations();
      } else if (action.dataset.operationAction === "clear") {
        this.operations = this.operations.filter((item) => item.state === "running" || item.state === "queued");
        this.renderOperations();
      }
    });
    this.list.addEventListener("contextmenu", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest(".files-row") !== null) return;
      event.preventDefault();
      this.selection.clear();
      this.selected = null;
      this.renderList();
      this.emptyMenu(event as MouseEvent);
    });
    this.list.addEventListener("click", (event) => {
      if (event.target !== this.list) return;
      this.selection.clear();
      this.selected = null;
      this.renderList();
    });
    this.root.addEventListener("keydown", (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return;
      }
      if (this.dual && target instanceof Node && this.dualPane.contains(target)) {
        this.handleDualKey(event);
        return;
      }
      const control = event.ctrlKey || event.metaKey;
      // Use the physical key for Ctrl shortcuts so they work on a Russian
      // layout, where event.key is Cyrillic.
      const physical = /^Key([A-Z])$/.exec(event.code)?.[1];
      const letter = (physical ?? event.key).toLowerCase();
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        this.back();
      } else if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        this.forward();
      } else if (event.altKey && event.key === "ArrowUp") {
        event.preventDefault();
        void this.go(parent(this.current));
      } else if (
        event.key === "ArrowDown" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowLeft" ||
        event.key === "ArrowRight" ||
        event.key === "Home" ||
        event.key === "End" ||
        event.key === "PageDown" ||
        event.key === "PageUp"
      ) {
        event.preventDefault();
        this.moveSelection(event.key, event.shiftKey);
      } else if (event.key === "Delete") {
        event.preventDefault();
        void this.removeEntries(this.selectedEntries(), event.shiftKey);
      } else if (event.key === "F2" && this.selection.size > 1) {
        event.preventDefault();
        void this.renameMany(this.selectedEntries());
      } else if (event.key === "F2" && this.selected !== null) {
        event.preventDefault();
        void this.rename(this.selected);
      } else if (event.key === "Enter" && this.selection.size > 1) {
        event.preventDefault();
        this.openEntries(this.selectedEntries());
      } else if (event.key === "Enter" && this.selected !== null) {
        event.preventDefault();
        void this.openEntry(this.selected);
      } else if (event.key === "F5") {
        event.preventDefault();
        void this.go(this.current);
      } else if (event.key === "Escape") {
        if (this.selection.size > 0) {
          this.selection.clear();
          this.selected = null;
          this.renderList();
        }
      } else if (event.key === "Backspace" && document.activeElement !== this.pathInput && document.activeElement !== this.search) {
        event.preventDefault();
        void this.go(parent(this.current));
      } else if (control && letter === "l") {
        event.preventDefault();
        this.pathInput.focus();
        this.pathInput.select();
      } else if (control && letter === "f") {
        event.preventDefault();
        this.search.focus();
        this.search.select();
      } else if (control && letter === "h") {
        event.preventDefault();
        this.setHidden(!this.showHidden);
      } else if (control && letter === "a") {
        event.preventDefault();
        for (const entry of this.visibleEntries()) this.selection.add(entry.path);
        this.selected = this.firstSelected();
        this.renderList();
      } else if (control && letter === "c") {
        event.preventDefault();
        this.copySelection(false);
      } else if (control && letter === "x") {
        event.preventDefault();
        this.copySelection(true);
      } else if (control && letter === "v") {
        event.preventDefault();
        void this.paste();
      } else if (control && event.shiftKey && letter === "n") {
        event.preventDefault();
        void this.createFolder();
      } else if (control && letter === "t") {
        event.preventDefault();
        void this.newTab();
      } else if (control && letter === "w") {
        event.preventDefault();
        this.closeTab(this.activeTab);
      }
    });
    this.root.setAttribute("tabindex", "0");
    this.root.setAttribute("data-window-autofocus", "");
  }

  private toolButton(iconName: string, label: string, action: () => void): HTMLElement {
    return h("button", {
      class: "files-tool",
      attrs: { title: label, "aria-label": label },
      on: { click: action },
    }, icon(iconName, 16));
  }

  private place(kind: string, label: string): HTMLElement {
    const icons: Record<string, string> = {
      home: "home",
      desktop: "monitor",
      documents: "file",
      downloads: "download",
      pictures: "camera",
      music: "volume",
      videos: "play",
      trash: "trash",
      root: "folder",
    };
    const button = h(
      "button",
      {
        class: "files-place",
        attrs: { type: "button", title: label },
        on: { click: () => this.goActive(this.placePath(kind)) },
      },
      icon(icons[kind] ?? "folder", 14),
      h("span", { class: "files-place-label", text: label }),
    );
    button.dataset.place = kind;
    return button;
  }

  /** Sidebar navigation follows the focused pane in dual-pane mode. */
  private goActive(path: string): void {
    if (this.dual && this.activePane === 2) {
      void this.goDual(path);
      return;
    }
    void this.go(path);
  }

  private placePath(kind: string): string {
    if (kind === "root") return "/";
    if (kind === "home") return this.home;
    if (kind === "trash") return this.trashDir;
    return join(this.home, kind.charAt(0).toUpperCase() + kind.slice(1));
  }

  private renderTabs(): void {
    const nodes: HTMLElement[] = this.tabs.map((tab, index) => {
      const name = tab.path === "/" ? "/" : baseName(tab.path) || "/";
      const button = h(
        "div",
        {
          class: `files-tab ${index === this.activeTab ? "active" : ""}`.trim(),
          attrs: { role: "tab", tabindex: "0" },
        },
        h("span", { class: "files-tab-name", text: name, attrs: { title: tab.path } }),
        this.tabs.length > 1
          ? h(
              "button",
              {
                class: "files-tab-close",
                attrs: { type: "button", "aria-label": this.text.closeTab, title: this.text.closeTab },
                on: {
                  click: (event) => {
                    event.stopPropagation();
                    this.closeTab(index);
                  },
                },
              },
              icon("close", 11),
            )
          : null,
      );
      button.addEventListener("click", () => void this.switchTab(index));
      button.addEventListener("auxclick", (event) => {
        if (event.button === 1) this.closeTab(index);
      });
      return button;
    });
    const add = h(
      "button",
      {
        class: "files-tab-add",
        attrs: { type: "button", title: this.text.newTab, "aria-label": this.text.newTab },
        on: { click: () => void this.newTab() },
      },
      icon("plus", 12),
    );
    replace(this.tabBar, ...nodes, add);
    this.tabBar.classList.toggle("single", this.tabs.length <= 1);
  }

  private saveTab(): void {
    const tab = this.tabs[this.activeTab];
    if (tab === undefined) return;
    tab.path = this.current;
    tab.history = [...this.history];
    tab.index = this.historyIndex;
  }

  private async newTab(path?: string): Promise<void> {
    this.saveTab();
    const target = path ?? (this.current !== "" ? this.current : this.home);
    this.tabs.push({ path: target, history: [], index: -1 });
    this.activeTab = this.tabs.length - 1;
    this.history = [];
    this.historyIndex = -1;
    await this.go(target);
    this.renderTabs();
  }

  private closeTab(index: number): void {
    if (index < 0 || index >= this.tabs.length) return;
    const wasActive = index === this.activeTab;
    this.tabs.splice(index, 1);
    if (this.tabs.length === 0) {
      this.tabs.push({ path: this.home, history: [], index: -1 });
      this.activeTab = 0;
      this.history = [];
      this.historyIndex = -1;
      void this.loadTab(0, false);
      return;
    }
    if (index < this.activeTab) this.activeTab -= 1;
    if (this.activeTab >= this.tabs.length) this.activeTab = this.tabs.length - 1;
    if (wasActive) void this.loadTab(this.activeTab, false);
    else this.renderTabs();
  }

  private async loadTab(index: number, saveCurrent: boolean): Promise<void> {
    if (saveCurrent) this.saveTab();
    this.activeTab = index;
    const tab = this.tabs[index];
    if (tab === undefined) return;
    this.history = [...tab.history];
    this.historyIndex = tab.index;
    await this.go(tab.path);
    this.renderTabs();
  }

  private async switchTab(index: number, force = false): Promise<void> {
    if (index === this.activeTab && !force) return;
    await this.loadTab(index, true);
  }

  private pushRecent(): void {
    if (this.current === "" || this.current === this.trashDir || this.current.startsWith(`${this.trashDir}/`)) return;
    this.recent = [this.current, ...this.recent.filter((path) => path !== this.current)].slice(0, 10);
    this.saveLists();
    this.renderRecent();
  }

  private renderFavorites(): void {
    if (this.favorites.length === 0) {
      replace(this.favoritesEl, h("div", { class: "files-side-empty", text: "—" }));
      return;
    }
    replace(
      this.favoritesEl,
      ...this.favorites.map((path) =>
        this.pathButton(path, () => {
          this.favorites = this.favorites.filter((item) => item !== path);
          this.saveLists();
          this.renderFavorites();
          this.renderList();
        }),
      ),
    );
  }

  private renderRecent(): void {
    const items = this.recent.slice(0, 6);
    if (items.length === 0) {
      replace(this.recentEl, h("div", { class: "files-side-empty", text: "—" }));
      return;
    }
    replace(this.recentEl, ...items.map((path) => this.pathButton(path)));
  }

  private pathButton(path: string, onRemove?: () => void): HTMLElement {
    const button = h(
      "button",
      {
        class: "files-place files-place-path",
        attrs: { type: "button", title: path },
        on: { click: () => this.goActive(path) },
      },
      icon("folder", 13),
      h("span", { class: "files-place-label", text: baseName(path) || path }),
    );
    if (onRemove !== undefined) {
      button.addEventListener("contextmenu", (event) => {
        event.preventDefault();
        onRemove();
      });
    }
    this.bindDrop(button, () => path);
    return button;
  }

  private toggleFavorite(path: string): void {
    if (this.favorites.includes(path)) {
      this.favorites = this.favorites.filter((item) => item !== path);
    } else {
      this.favorites = [path, ...this.favorites];
    }
    this.saveLists();
    this.renderFavorites();
  }

  private bindDrop(element: HTMLElement, target: () => string): void {
    element.addEventListener("dragover", (event) => {
      if (!hasFileDrag(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer !== null) event.dataTransfer.dropEffect = event.ctrlKey ? "copy" : "move";
      element.classList.add("drop-target");
    });
    element.addEventListener("dragleave", () => element.classList.remove("drop-target"));
    element.addEventListener("drop", (event) => {
      element.classList.remove("drop-target");
      const paths = this.draggedPaths(event);
      if (paths.length === 0) return;
      event.preventDefault();
      event.stopPropagation();
      void this.transfer(paths, target(), event.ctrlKey);
    });
  }

  private draggedPaths(event: DragEvent): string[] {
    const data = event.dataTransfer;
    if (data === null) return [];
    const raw = data.getData(FILES_MIME) || data.getData(DESKTOP_MIME) || "";
    if (raw === "") return [];
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed)
        ? parsed.filter((value): value is string => typeof value === "string")
        : [];
    } catch {
      return [];
    }
  }

  private async transfer(paths: readonly string[], target: string, copy: boolean): Promise<void> {
    if (target === this.trashDir) {
      const entries: Entry[] = paths.map((path) => ({
        name: baseName(path),
        path,
        directory: false,
        size: 0,
        modifiedMs: undefined,
      }));
      await this.removeEntries(entries, false);
      return;
    }
    const sources = [...new Set(paths)].filter(
      (path) => path !== target && !target.startsWith(`${path}/`) && parent(path) !== target,
    );
    if (sources.length === 0) return;
    if (!copy) {
      const confirmed = await this.options.confirm({
        title: this.text.moveTitle,
        message: this.text.moveConfirm.replace("{count}", String(sources.length)),
        detail: this.text.moveMessage.replace("{target}", target),
        confirmText: this.text.moveTitle,
        cancelText: this.text.cancel,
      });
      if (!confirmed) return;
    }
    this.enqueueTransfer(sources, target, copy);
  }

  private enqueueTransfer(paths: readonly string[], target: string, copy: boolean): void {
    this.operations.push({
      id: ++this.operationSeq,
      kind: copy ? "copy" : "move",
      sources: [...paths],
      target,
      done: 0,
      failed: 0,
      skipped: 0,
      state: "queued",
      cancel: false,
      sizes: [],
      doneBytes: 0,
      totalBytes: 0,
      startedAt: 0,
      current: "",
      currentIndex: -1,
      baseBytes: 0,
      pid: 0,
      paused: false,
      speedLimit: this.speedLimit,
      rate: 0,
      conflictAll: "",
    });
    this.operationsOpen = true;
    this.renderOperations();
    this.options.notify(this.text.pasteQueued.replace("{count}", String(paths.length)));
    void this.runQueue();
  }

  private async runQueue(): Promise<void> {
    if (this.operationBusy) return;
    this.operationBusy = true;
    const runStartedAt = Date.now();
    try {
      for (;;) {
        const operation = this.operations.find((item) => item.state === "queued");
        if (operation === undefined) break;
        if (operation.cancel) {
          operation.state = "cancelled";
          this.renderOperations();
          continue;
        }
        operation.state = "running";
        operation.startedAt = Date.now();
        operation.totalBytes = 0;
        operation.sizes = [];
        operation.doneBytes = 0;
        operation.baseBytes = 0;
        operation.rate = 0;
        for (const source of operation.sources) {
          if (operation.cancel) break;
          const sizeText = await this.options.run([
            "sh",
            "-c",
            `timeout 15 du -sb -- ${shq(source)} 2>/dev/null | cut -f1`,
          ]);
          const size = Number(sizeText.trim());
          operation.sizes.push(Number.isFinite(size) ? size : 0);
          operation.totalBytes += Number.isFinite(size) ? size : 0;
        }
        this.renderOperations();
        let sourceIndex = 0;
        for (const source of operation.sources) {
          if (operation.cancel) {
            operation.state = "cancelled";
            break;
          }
          operation.current = baseName(source);
          operation.currentIndex = sourceIndex;
          operation.baseBytes = operation.doneBytes;
          operation.rate = 0;
          const sourceSize = operation.sizes[sourceIndex] ?? 0;
          let target = join(operation.target, baseName(source));
          if (target === source) {
            operation.done += 1;
            operation.doneBytes += sourceSize;
            sourceIndex += 1;
            continue;
          }
          if (await this.pathExists(target)) {
            let action: ConflictAction | "" = operation.conflictAll;
            if (action === "") {
              const decision = await this.conflictDialog(baseName(source));
              action = decision.action;
              if (decision.applyAll) operation.conflictAll = action;
            }
            if (operation.cancel) {
              operation.state = "cancelled";
              break;
            }
            if (action === "cancel") {
              operation.cancel = true;
              operation.state = "cancelled";
              break;
            }
            if (action === "skip") {
              operation.skipped += 1;
              operation.doneBytes += sourceSize;
              sourceIndex += 1;
              this.renderOperations();
              continue;
            }
            if (action === "rename") {
              target = await this.uniqueTransferTarget(
                operation.target,
                baseName(source),
                await this.isDirectory(source),
              );
            } else {
              const removed = await this.runChecked(["rm", "-rf", "--", target]);
              if (!removed.ok) {
                operation.failed += 1;
                this.options.notify(
                  `${this.text.operationFailed.replace("{name}", baseName(source))}: ${removed.output || this.text.deleteFailed}`,
                );
                operation.pid = 0;
                operation.paused = false;
                operation.rate = 0;
                sourceIndex += 1;
                this.renderOperations();
                continue;
              }
            }
          }
          this.renderOperations();
          const baseline = operation.doneBytes;
          const result =
            operation.kind === "copy"
              ? await this.copyTransfer(operation, source, target)
              : await this.moveTransfer(operation, source, target);
          if (result === "cancelled") {
            operation.state = "cancelled";
            break;
          }
          if (result === "ok") {
            operation.done += 1;
            operation.doneBytes = baseline + sourceSize;
          } else {
            operation.failed += 1;
          }
          operation.pid = 0;
          operation.paused = false;
          operation.rate = 0;
          sourceIndex += 1;
          this.renderOperations();
        }
        if (operation.state === "running") {
          operation.state = "done";
          operation.doneBytes = Math.max(operation.doneBytes, operation.totalBytes);
          operation.rate = 0;
        }
        this.renderOperations();
      }
    } finally {
      this.operationBusy = false;
    }
    if (this.operations.some((item) => item.state === "queued")) {
      void this.runQueue();
      return;
    }
    const succeeded = this.operations.some(
      (item) => item.state === "done" && item.done > 0 && item.startedAt >= runStartedAt,
    );
    const touched = this.operations.some(
      (item) =>
        item.state === "done" &&
        item.done > 0 &&
        item.startedAt >= runStartedAt &&
        (item.target === this.current || item.target === this.dualPath),
    );
    if (touched) {
      await this.go(this.current);
      if (this.dual) await this.goDual(this.dualPath);
    }
    if (succeeded) this.changed();
  }

  private async copyTransfer(
    operation: FileOperation,
    source: string,
    target: string,
  ): Promise<"ok" | "failed" | "cancelled"> {
    const { pid, logFile } = await this.startTransfer(operation, source, target, true);
    if (pid <= 0) {
      const log = await this.options.run(["sh", "-c", `cat ${shq(logFile)} 2>/dev/null`]);
      this.options.notify(
        `${this.text.operationFailed.replace("{name}", operation.current)}: ${log.trim().split(/\r?\n/).slice(-2).join(" ")}`,
      );
      return "failed";
    }
    return this.monitorTransfer(operation, pid, logFile, target, source, true);
  }

  private async moveTransfer(
    operation: FileOperation,
    source: string,
    target: string,
  ): Promise<"ok" | "failed" | "cancelled"> {
    const { pid, logFile } = await this.startTransfer(operation, source, target, false);
    if (pid <= 0) {
      const log = await this.options.run(["sh", "-c", `cat ${shq(logFile)} 2>/dev/null`]);
      this.options.notify(
        `${this.text.operationFailed.replace("{name}", operation.current)}: ${log.trim().split(/\r?\n/).slice(-2).join(" ")}`,
      );
      return "failed";
    }
    return this.monitorTransfer(operation, pid, logFile, target, source, false);
  }

  private async startTransfer(
    operation: FileOperation,
    source: string,
    target: string,
    copy: boolean,
  ): Promise<{ pid: number; logFile: string }> {
    const token = `${operation.id}-${operation.currentIndex}`;
    const pidFile = `/tmp/infinity-files-${token}.pid`;
    const logFile = `/tmp/infinity-files-${token}.log`;
    const limit = copy && operation.speedLimit > 0 ? ` --bwlimit=${operation.speedLimit}` : "";
    const inner = copy
      ? `echo $$ > "$3"; rsync -a --inplace${limit} -- "$1" "$2"; status=$?; printf '\\n__EXIT:%s\\n' "$status" >> "$4"; exit "$status"`
      : `echo $$ > "$3"; mv -- "$1" "$2"; status=$?; printf '\\n__EXIT:%s\\n' "$status" >> "$4"; exit "$status"`;
    const script =
      `rm -f ${shq(pidFile)} ${shq(logFile)}; ` +
      `setsid sh -c ${shq(inner)} infinity-files ${shq(source)} ${shq(target)} ${shq(pidFile)} ${shq(logFile)} ` +
      `< /dev/null >${shq(logFile)} 2>&1 &`;
    await this.options.run(["sh", "-c", script]);
    let pid = 0;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const output = await this.options.run(["sh", "-c", `cat ${shq(pidFile)} 2>/dev/null`]);
      pid = Number(output.trim());
      if (Number.isFinite(pid) && pid > 0) break;
      await delay(100);
    }
    return { pid: Number.isFinite(pid) && pid > 0 ? pid : 0, logFile };
  }

  private async monitorTransfer(
    operation: FileOperation,
    pid: number,
    logFile: string,
    target: string,
    source: string,
    copy: boolean,
  ): Promise<"ok" | "failed" | "cancelled"> {
    let pausedSent = false;
    let lastBytes = operation.doneBytes;
    let lastAt = Date.now();
    for (;;) {
      if (operation.cancel) {
        await this.signalPid(pid, "CONT");
        await this.signalPid(pid, "TERM");
        await delay(180);
        if (!copy && !(await this.pathExists(source))) return "ok";
        await this.options.run(["sh", "-c", `rm -rf -- ${shq(target)} 2>/dev/null || true`]);
        return "cancelled";
      }
      if (operation.paused !== pausedSent) {
        await this.signalPid(pid, operation.paused ? "STOP" : "CONT");
        pausedSent = operation.paused;
        this.renderOperations();
      }
      if (!operation.paused) {
        const sizeText = await this.options.run([
          "sh",
          "-c",
          `timeout 15 du -sb -- ${shq(target)} 2>/dev/null | cut -f1`,
        ]);
        const size = Number(sizeText.trim());
        if (Number.isFinite(size) && size >= 0) {
          const total = operation.totalBytes > 0 ? operation.totalBytes : operation.baseBytes + size;
          operation.doneBytes = Math.min(total, operation.baseBytes + size);
          const now = Date.now();
          const elapsed = (now - lastAt) / 1000;
          if (elapsed >= 0.7) {
            operation.rate = Math.max(0, (operation.doneBytes - lastBytes) / elapsed);
            lastBytes = operation.doneBytes;
            lastAt = now;
            this.renderOperations();
          }
        }
      }
      if (!(await this.pidAlive(pid))) {
        const log = await this.options.run(["sh", "-c", `cat ${shq(logFile)} 2>/dev/null`]);
        const raw = log.replace(/\r/g, "").trim();
        const exit = /(?:^|\n)__EXIT:(\d+)\s*$/.exec(raw);
        const text = raw.replace(/\n?__EXIT:\d+\s*$/, "").trim();
        const failed =
          exit !== null
            ? Number(exit[1]) !== 0
            : text !== "" && /error|cannot|failed|denied|No such|not permitted/i.test(text);
        if (!failed) return "ok";
        this.options.notify(
          `${this.text.operationFailed.replace("{name}", operation.current)}: ${text.split(/\r?\n/).slice(-3).join(" ") || `exit ${exit?.[1] ?? "?"}`}`,
        );
        return "failed";
      }
      await delay(500);
    }
  }

  private async pidAlive(pid: number): Promise<boolean> {
    const output = await this.options.run([
      "sh",
      "-c",
      `kill -0 ${Math.round(pid)} 2>/dev/null && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  private async signalPid(pid: number, signal: string): Promise<void> {
    const safe = Math.round(pid);
    if (safe <= 0) return;
    await this.options.run([
      "sh",
      "-c",
      `kill -s ${signal} -- -${safe} 2>/dev/null || kill -s ${signal} ${safe} 2>/dev/null || true`,
    ]);
  }

  private async isDirectory(path: string): Promise<boolean> {
    const output = await this.options.run([
      "sh",
      "-c",
      `test -d ${shq(path)} && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  private conflictDialog(name: string): Promise<{ action: ConflictAction; applyAll: boolean }> {
    return new Promise((resolve) => {
      const checkbox = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
      const close = (action: ConflictAction): void => {
        backdrop.remove();
        resolve({ action, applyAll: checkbox.checked });
      };
      const button = (label: string, action: ConflictAction, primary = false): HTMLElement =>
        h("button", {
          class: primary ? "primary-button" : "secondary-button",
          text: label,
          attrs: { type: "button" },
          on: { click: () => close(action) },
        });
      const backdrop = h(
        "div",
        { class: "modal-backdrop files-modal files-conflict-backdrop" },
        h(
          "div",
          { class: "modal-card files-conflict" },
          h("div", { class: "modal-copy" }, h("h2", { text: this.text.conflictTitle })),
          h("p", { text: this.text.conflictMessage.replace("{name}", name) }),
          h(
            "label",
            { class: "files-conflict-all" },
            checkbox,
            h("span", { text: this.text.applyAll }),
          ),
          h(
            "div",
            { class: "modal-actions files-conflict-actions" },
            button(this.text.replace, "replace", true),
            button(this.text.skip, "skip"),
            button(this.text.renameConflict, "rename"),
            button(this.text.cancel, "cancel"),
          ),
        ),
      );
      backdrop.addEventListener("pointerdown", (event) => {
        if (event.target === backdrop) close("cancel");
      });
      backdrop.addEventListener("keydown", (event) => {
        if (event.key === "Escape") close("cancel");
      });
      const host = document.querySelector(".desktop") ?? document.body;
      host.append(backdrop);
    });
  }

  private renderOperations(): void {
    const active = this.operations.filter(
      (item) => item.state === "running" || item.state === "queued",
    ).length;
    const toggle = this.root.querySelector<HTMLElement>(".files-operations-toggle");
    if (toggle !== null) {
      toggle.classList.toggle("has-work", active > 0);
      toggle.dataset.count = String(active);
    }
    this.operationsPanel.classList.toggle(
      "open",
      this.operationsOpen && (this.operations.length > 0 || active > 0),
    );
    if (this.operations.length === 0) {
      replace(this.operationsList, h("div", { class: "files-op-empty", text: this.text.operationEmpty }));
      return;
    }
    replace(
      this.operationsList,
      ...this.operations.map((operation) => {
        const total = operation.sources.length;
        const finished = operation.done + operation.failed + operation.skipped;
        const bytePercent =
          operation.totalBytes > 0
            ? Math.round((operation.doneBytes / operation.totalBytes) * 100)
            : 0;
        const percent = operation.totalBytes > 0 ? bytePercent : total === 0 ? 0 : Math.round((finished / total) * 100);
        const stateText =
          operation.state === "done"
            ? this.text.operationDone
            : operation.state === "cancelled"
              ? this.text.operationCancelled
              : operation.paused
                ? this.text.paused
                : this.text.operationProgress
                    .replace("{done}", String(finished))
                    .replace("{total}", String(total));
        const running = operation.state === "running" || operation.state === "queued";
        const first = operation.sources[0];
        const elapsed = operation.startedAt > 0 ? Math.max(1, (Date.now() - operation.startedAt) / 1000) : 0;
        const rate = operation.rate > 0 ? operation.rate : elapsed > 0 ? operation.doneBytes / elapsed : 0;
        const remaining = rate > 0 ? Math.max(0, (operation.totalBytes - operation.doneBytes) / rate) : 0;
        const limitText =
          operation.kind === "copy" && operation.speedLimit > 0 && operation.state === "running"
            ? ` · ${this.text.speedLimit}: ${
                operation.speedLimit >= 1024
                  ? this.text.speedMB.replace("{value}", String(operation.speedLimit / 1024))
                  : this.text.speedValue.replace("{value}", String(operation.speedLimit))
              }`
            : "";
        return h(
          "div",
          { class: `files-op ${operation.state}` },
          h(
            "div",
            { class: "files-op-head" },
            h("b", {
              text: (operation.kind === "copy" ? this.text.copying : this.text.moving).replace(
                "{name}",
                operation.current || (first === undefined ? "" : baseName(first)),
              ),
            }),
            h("span", { class: "files-op-state", text: stateText }),
            operation.state === "running"
              ? h(
                  "button",
                  {
                    class: "files-op-action",
                    attrs: {
                      type: "button",
                      "data-operation-action": "pause",
                      "data-operation-id": String(operation.id),
                      title: operation.paused ? this.text.resume : this.text.pause,
                    },
                  },
                  icon(operation.paused ? "play" : "pause", 12),
                )
              : null,
            h(
              "button",
              {
                class: "files-op-close",
                attrs: {
                  type: "button",
                  "data-operation-action": running ? "cancel" : "dismiss",
                  "data-operation-id": String(operation.id),
                  title: running ? this.text.cancelOperation : this.text.operationDone,
                },
              },
              icon(running ? "close" : "check", 12),
            ),
          ),
          h(
            "div",
            { class: "files-op-track" },
            h("span", { class: "files-op-fill", style: { width: `${percent}%` } }),
          ),
          h("div", {
            class: "files-op-target",
            text: operation.totalBytes > 0
              ? `${formatSize(operation.doneBytes)} / ${formatSize(operation.totalBytes)} · ${formatSize(rate)}/s · ${remaining > 0 ? remaining.toFixed(0) + " s" : "—"}${limitText}`
              : operation.target,
          }),
          h("div", { class: "files-op-target", text: operation.target }),
          operation.current !== "" ? h("div", { class: "files-op-current", text: operation.current }) : null,
          operation.skipped > 0
            ? h("div", {
                class: "files-op-current",
                text: `${this.text.skip}: ${operation.skipped}`,
              })
            : null,
          operation.failed > 0
            ? h("div", {
                class: "files-op-error",
                text: this.text.operationFailed.replace("{name}", String(operation.failed)),
              })
            : null,
        );
      }),
      active === 0
        ? h("button", {
            class: "secondary-button files-op-clear",
            attrs: { type: "button", "data-operation-action": "clear" },
            text: this.text.clearFinished,
          })
        : null,
    );
  }

  private async loadMounts(): Promise<void> {
    const output = await this.options.run([
      "lsblk",
      "-P",
      "-o",
      "NAME,LABEL,MOUNTPOINT,FSTYPE,SIZE,RM,TYPE",
    ]);
    const mounts: MountInfo[] = [];
    for (const line of output.split("\n")) {
      if (line.trim() === "") continue;
      const fields: Record<string, string> = {};
      const regex = /([A-Z]+)="([^"]*)"/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(line)) !== null) {
        fields[match[1] ?? ""] = match[2] ?? "";
      }
      const type = fields.TYPE ?? "";
      if (type !== "part" && type !== "disk" && type !== "crypt" && type !== "lvm") continue;
      const removable = fields.RM === "1";
      const mountpoint = fields.MOUNTPOINT ?? "";
      if (mountpoint === "" && !removable) continue;
      mounts.push({
        name: fields.NAME ?? "",
        label: fields.LABEL ?? "",
        mountpoint,
        fstype: fields.FSTYPE ?? "",
        size: fields.SIZE ?? "",
        removable,
      });
    }
    this.mounts = mounts.slice(0, 12);
    this.renderMounts();
  }

  private renderMounts(): void {
    if (this.mounts.length === 0) {
      replace(this.mountsEl, h("div", { class: "files-side-empty", text: "—" }));
      return;
    }
    replace(
      this.mountsEl,
      ...this.mounts.map((mount) => {
        const label = mount.label !== "" ? mount.label : mount.name;
        const detail = [mount.size, mount.fstype].filter(Boolean).join(" · ");
        return h(
          "div",
          { class: "files-mount" },
          h(
            "button",
            {
              class: "files-place files-place-path",
              attrs: { type: "button", title: mount.mountpoint || `/dev/${mount.name}` },
              on: {
                click: () => {
                  if (mount.mountpoint !== "") this.goActive(mount.mountpoint);
                },
              },
            },
            icon("layers", 13),
            h("span", { class: "files-place-label", text: label }),
            detail === "" ? null : h("span", { class: "files-mount-meta", text: detail }),
          ),
          h(
            "button",
            {
              class: "files-mount-action",
              attrs: {
                type: "button",
                title: mount.mountpoint === "" ? this.text.mount : this.text.unmount,
              },
              on: {
                click: () =>
                  void this.diskAction(mount, mount.mountpoint === "" ? "mount" : "unmount"),
              },
            },
            icon(mount.mountpoint === "" ? "play" : "eject", 12),
          ),
        );
      }),
    );
  }

  private async diskAction(mount: MountInfo, action: "mount" | "unmount"): Promise<void> {
    const result = await this.runChecked(["udisksctl", action, "-b", `/dev/${mount.name}`]);
    if (!result.ok) {
      this.options.notify(`${this.text.mountFailed}: ${result.output || this.text.error}`);
      return;
    }
    await this.loadMounts();
  }

  private loadServers(): void {
    try {
      const raw = JSON.parse(localStorage.getItem("infinityos.domicile.files.servers") ?? "[]") as unknown;
      if (!Array.isArray(raw)) return;
      this.servers = raw
        .filter((value): value is Record<string, unknown> => value !== null && typeof value === "object")
        .map((value, index) => {
          const protocol = String(value.protocol ?? "smb").toLowerCase();
          return {
            id: String(value.id ?? `server-${index}`),
            name: String(value.name ?? ""),
            protocol: (["smb", "ftp", "sftp", "dav", "nfs"].includes(protocol)
              ? protocol
              : "smb") as ServerEntry["protocol"],
            host: String(value.host ?? ""),
            port: String(value.port ?? ""),
            path: String(value.path ?? ""),
            username: String(value.username ?? ""),
            anonymous: value.anonymous === true,
            hasPassword: value.hasPassword === true,
            ...(typeof value.password === "string" ? { password: value.password } : {}),
          };
        })
        .filter((value) => value.host !== "");
    } catch {
      this.servers = [];
    }
    for (const entry of this.servers) {
      if (typeof entry.password === "string" && entry.password !== "") {
        const password = decodeBase64(entry.password);
        if (password !== "") this.serverPasswords.set(entry.id, password);
      }
    }
  }

  private saveServers(): void {
    try {
      localStorage.setItem(
        "infinityos.domicile.files.servers",
        JSON.stringify(
          this.servers.map((entry) => ({
            ...entry,
            password: this.secretTool === true ? undefined : entry.password,
          })),
        ),
      );
    } catch {
      // Storage is optional.
    }
  }

  private async hasSecretTool(): Promise<boolean> {
    if (this.secretTool !== undefined) return this.secretTool;
    const output = await this.options.run([
      "sh",
      "-c",
      "command -v secret-tool >/dev/null 2>&1 && echo yes || echo no",
    ]);
    this.secretTool = output.trim() === "yes";
    return this.secretTool;
  }

  private async storeServerPassword(entry: ServerEntry, password: string): Promise<void> {
    if (password === "") {
      entry.hasPassword = false;
      entry.password = undefined;
      this.serverPasswords.delete(entry.id);
      await this.clearServerPassword(entry);
      return;
    }
    this.serverPasswords.set(entry.id, password);
    entry.hasPassword = true;
    if (await this.hasSecretTool()) {
      entry.password = undefined;
      const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const secretDir = `/tmp/infinity-files-secret-${suffix}`;
      const prepared = await this.runChecked(["mkdir", "-m", "700", "--", secretDir]);
      if (prepared.ok) {
        try {
          const secretPath = join(secretDir, "secret");
          await this.options.domicile.files.write(secretPath, `${password}\n`);
          await this.options.run(["chmod", "600", secretPath]);
          await this.options.run([
            "sh",
            "-c",
            `cat ${shq(secretPath)} | secret-tool store --label=${shq(`Infinity Files: ${entry.name || entry.host}`)} ` +
              `service infinity-files server ${shq(entry.id)}`,
          ]);
        } catch {
          entry.password = encodeBase64(password);
        } finally {
          await this.options.run(["sh", "-c", `rm -rf -- ${shq(secretDir)}`]);
        }
      } else {
        entry.password = encodeBase64(password);
      }
    } else {
      entry.password = encodeBase64(password);
    }
  }

  private async readServerPassword(entry: ServerEntry): Promise<string> {
    const cached = this.serverPasswords.get(entry.id);
    if (cached !== undefined) return cached;
    if (await this.hasSecretTool()) {
      const output = await this.options.run([
        "sh",
        "-c",
        `secret-tool lookup service infinity-files server ${shq(entry.id)} 2>/dev/null`,
      ]);
      const password = output.trim();
      if (password !== "") this.serverPasswords.set(entry.id, password);
      return password;
    }
    if (typeof entry.password === "string") {
      const password = decodeBase64(entry.password);
      if (password !== "") this.serverPasswords.set(entry.id, password);
      return password;
    }
    return "";
  }

  private async clearServerPassword(entry: ServerEntry): Promise<void> {
    this.serverPasswords.delete(entry.id);
    if (await this.hasSecretTool()) {
      await this.options.run([
        "sh",
        "-c",
        `secret-tool clear service infinity-files server ${shq(entry.id)} 2>/dev/null || true`,
      ]);
    }
  }

  private showServers(): void {
    const host = document.querySelector(".desktop") ?? document.body;
    this.closeMenus();
    let editing = "";
    const list = h("div", { class: "files-servers-list" });
    const message = h("p", { class: "files-server-hint" });
    const nameInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: this.text.serverName, spellcheck: "false" },
    }) as HTMLInputElement;
    const protocolSelect = h("select", { class: "files-server-input" }) as HTMLSelectElement;
    for (const value of ["smb", "ftp", "sftp", "dav", "nfs"]) {
      protocolSelect.append(h("option", { text: value.toUpperCase(), attrs: { value } }));
    }
    const hostInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: `${this.text.host} / IP`, spellcheck: "false" },
    }) as HTMLInputElement;
    const portInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: this.text.port, spellcheck: "false" },
    }) as HTMLInputElement;
    const pathInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: this.text.share, spellcheck: "false" },
    }) as HTMLInputElement;
    const userInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: this.text.username, spellcheck: "false" },
    }) as HTMLInputElement;
    const passwordInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "password", placeholder: this.text.password, spellcheck: "false" },
    }) as HTMLInputElement;
    const anonymousInput = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    const rememberInput = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    rememberInput.checked = true;

    const fill = (entry?: ServerEntry): void => {
      editing = entry?.id ?? "";
      nameInput.value = entry?.name ?? "";
      protocolSelect.value = entry?.protocol ?? "smb";
      hostInput.value = entry?.host ?? "";
      portInput.value = entry?.port ?? "";
      pathInput.value = entry?.path ?? "";
      userInput.value = entry?.username ?? "";
      passwordInput.value = "";
      passwordInput.placeholder = entry?.hasPassword ? "••••••••" : this.text.password;
      anonymousInput.checked = entry?.anonymous ?? false;
      rememberInput.checked = entry?.hasPassword ?? true;
      message.textContent = "";
    };

    const rows = (): void => {
      if (this.servers.length === 0) {
        replace(list, h("div", { class: "files-side-empty", text: this.text.noServers }));
        return;
      }
      replace(
        list,
        ...this.servers.map((entry) => {
          const uri = `${entry.protocol}://${entry.username ? `${entry.username}@` : ""}${entry.host}${entry.path ? `/${entry.path.replace(/^\/+/, "")}` : ""}`;
          return h(
            "div",
            { class: "files-server-row" },
            h(
              "div",
              { class: "files-server-info" },
              h("b", { text: entry.name || entry.host }),
              h("span", { text: uri, attrs: { title: uri } }),
            ),
            h(
              "button",
              {
                class: "ghost-button",
                text: this.text.openServer,
                attrs: { type: "button" },
                on: {
                  click: () => {
                    backdrop.remove();
                    void this.openServer(entry);
                  },
                },
              },
            ),
            h(
              "button",
              {
                class: "ghost-button",
                text: this.text.editServer,
                attrs: { type: "button" },
                on: { click: () => fill(entry) },
              },
            ),
            h(
              "button",
              {
                class: "ghost-button danger",
                text: this.text.deleteServer,
                attrs: { type: "button" },
                on: {
                  click: () => {
                    this.servers = this.servers.filter((item) => item.id !== entry.id);
                    void this.clearServerPassword(entry);
                    this.saveServers();
                    if (editing === entry.id) fill();
                    rows();
                    this.options.notify(this.text.serverDeleted);
                  },
                },
              },
            ),
          );
        }),
      );
    };

    const save = h("button", {
      class: "primary-button",
      text: this.text.saveServer,
      attrs: { type: "button" },
      on: {
        click: () => {
          void (async () => {
            const hostValue = hostInput.value.trim();
            if (hostValue === "") {
              message.textContent = this.text.serverFields;
              return;
            }
            const existing = this.servers.find((entry) => entry.id === editing);
            const entry: ServerEntry = {
              id: existing?.id ?? `srv-${Date.now().toString(36)}`,
              name: nameInput.value.trim() || hostValue,
              protocol: protocolSelect.value as ServerEntry["protocol"],
              host: hostValue,
              port: portInput.value.trim(),
              path: pathInput.value.trim(),
              username: userInput.value.trim(),
              anonymous: anonymousInput.checked,
              hasPassword: existing?.hasPassword ?? false,
              ...(existing?.password !== undefined ? { password: existing.password } : {}),
            };
            const password = passwordInput.value;
            if (rememberInput.checked) {
              if (password !== "" || existing === undefined) {
                await this.storeServerPassword(entry, password);
              }
            } else {
              await this.storeServerPassword(entry, "");
            }
            if (existing === undefined) this.servers = [...this.servers, entry];
            else this.servers = this.servers.map((item) => (item.id === entry.id ? entry : item));
            this.saveServers();
            fill();
            rows();
            this.options.notify(this.text.serverSaved);
          })();
        },
      },
    });
    const addButton = h("button", {
      class: "ghost-button",
      text: this.text.addServer,
      attrs: { type: "button" },
      on: { click: () => fill() },
    });
    const closeButton = h("button", {
      class: "files-op-close",
      attrs: { type: "button", title: this.text.cancel, "aria-label": this.text.cancel },
      on: { click: () => backdrop.remove() },
    }, icon("close", 14));
    const backdrop = h(
      "div",
      { class: "modal-backdrop files-modal files-servers-backdrop" },
      h(
        "div",
        { class: "modal-card files-servers" },
        h("div", { class: "files-servers-head" },
          h("h2", { text: this.text.networkTitle }),
          closeButton,
        ),
        h("div", { class: "files-servers-body" },
          h("div", { class: "files-servers-column" },
            h("div", { class: "files-servers-title" }, h("b", { text: this.text.networkTitle }), addButton),
            list,
          ),
          h("div", { class: "files-servers-column files-server-editor" },
            h("div", { class: "files-servers-title", text: this.text.addServer }),
            h("div", { class: "files-server-grid" },
              nameInput,
              hostInput,
              protocolSelect,
              portInput,
              pathInput,
              userInput,
              passwordInput,
            ),
            h("label", { class: "files-server-check" }, anonymousInput, h("span", { text: this.text.anonymous })),
            h("label", { class: "files-server-check" }, rememberInput, h("span", { text: this.text.remember })),
            message,
            h("p", { class: "files-server-hint", text: this.text.serverPasswordHint }),
            h("div", { class: "modal-actions" }, save),
          ),
        ),
      ),
    );
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    host.append(backdrop);
    void this.hasSecretTool().then((available) => {
      if (!available) message.textContent = this.text.serverPasswordFallback;
    });
    fill();
    rows();
  }

  private async openServer(entry: ServerEntry): Promise<void> {
    this.options.notify(this.text.connecting);
    const password = entry.anonymous ? "" : await this.readServerPassword(entry);
    const user = entry.username.trim();
    // Never put the password in the URI/argv: it would be visible in the
    // process list. GVfs asks for it on stdin, so feed it from a 0600 file
    // inside a private 0700 directory and remove both afterwards.
    const auth = user === "" ? "" : `${encodeURIComponent(user)}@`;
    const port = entry.port.trim() !== "" ? `:${entry.port.trim()}` : "";
    const rawPath = entry.path.trim().replace(/^\/+/, "");
    const path =
      rawPath === ""
        ? ""
        : `/${rawPath.split("/").filter(Boolean).map((part) => encodeURIComponent(part)).join("/")}`;
    const uri = `${entry.protocol}://${auth}${entry.host.trim()}${port}${path}`;
    let credentialsDir = "";
    let mounted: { ok: boolean; output: string } = { ok: false, output: "" };
    try {
      if (password === "") {
        mounted = await this.runChecked(["timeout", "30", "gio", "mount", uri]);
      } else {
        const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
        credentialsDir = `/tmp/infinity-files-mount-${suffix}`;
        const prepared = await this.runChecked(["mkdir", "-m", "700", "--", credentialsDir]);
        if (!prepared.ok) {
          this.options.notify(`${this.text.serverFailed}: ${prepared.output || this.text.error}`);
          return;
        }
        const credentialsPath = join(credentialsDir, "credentials");
        await this.options.domicile.files.write(credentialsPath, `${password}\n`);
        await this.options.run(["chmod", "600", credentialsPath]);
        mounted = await this.runChecked([
          "sh",
          "-c",
          `cat ${shq(credentialsPath)} | timeout 30 gio mount ${shq(uri)}`,
        ]);
      }
    } catch (error) {
      this.options.notify(
        `${this.text.serverFailed}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    } finally {
      if (credentialsDir !== "") {
        await this.options.run(["sh", "-c", `rm -rf -- ${shq(credentialsDir)}`]);
      }
    }
    if (!mounted.ok) {
      const detail = mounted.output.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
      this.options.notify(`${this.text.serverFailed}${detail !== "" ? `: ${detail}` : ""}`);
      return;
    }
    const listing = await this.options.run([
      "sh",
      "-c",
      `for d in /run/user/$(id -u)/gvfs/* "$HOME/.gvfs"/*; do [ -d "$d" ] && printf '%s\\n' "$d"; done 2>/dev/null`,
    ]);
    const dirs = listing
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    const needle = entry.host.trim().split(".")[0]?.toLowerCase() ?? "";
    const mountpoint =
      dirs.find((dir) => needle !== "" && dir.toLowerCase().includes(needle)) ?? "";
    if (mountpoint === "") {
      this.options.notify(`${this.text.serverOpening} ${mounted.output}`.trim());
      return;
    }
    this.goActive(mountpoint);
    this.options.notify(this.text.connected);
    await this.loadMounts();
  }

  private async go(path: string, recordHistory = true): Promise<void> {
    const target = path.startsWith("/") ? path : join(this.home, path);
    this.current = target.replace(/\/+$/, "") || "/";
    const token = ++this.navToken;
    const dir = this.current;
    this.pathInput.value = this.current;
    if (recordHistory && this.history[this.historyIndex] !== this.current) {
      this.history = this.history.slice(0, this.historyIndex + 1);
      this.history.push(this.current);
      this.historyIndex = this.history.length - 1;
    }
    this.saveTab();
    this.renderTabs();
    this.selected = null;
    this.selection.clear();
    this.anchorPath = null;
    this.query = "";
    this.searchResults = null;
    this.searchMatched = 0;
    this.search.value = "";
    replace(this.list, h("div", { class: "files-empty", text: this.text.loading }));
    this.renderCrumbs();
    try {
      const result = await this.options.domicile.files.readDir(dir);
      if (token !== this.navToken) return;
      const raw = resultOr<DirEntryLike[]>(result, []);
      const entries = await Promise.all(
        raw.map(async (entry) => {
          const entryPath = join(dir, entry.name);
          let stat: StatLike = {};
          try {
            stat = resultOr<StatLike>(await this.options.domicile.files.stat(entryPath), {});
          } catch {
            // The entry may have vanished between readDir and stat.
          }
          return {
            name: entry.name,
            path: entryPath,
            directory: entry.fileType === 1 || stat.fileType === 1,
            size: typeof stat.size === "number" ? stat.size : 0,
            modifiedMs: stat.modifiedMs,
          };
        }),
      );
      if (token !== this.navToken) return;
      this.entries = entries;
      this.renderList();
      this.pushRecent();
    } catch {
      if (token !== this.navToken) return;
      replace(this.list, h("div", { class: "files-empty", text: this.text.empty }));
      this.renderStatus();
    }
  }

  private renderCrumbs(): void {
    const parts = this.current.split("/").filter(Boolean);
    const nodes: HTMLElement[] = [
      h("button", {
        class: "files-crumb",
        text: "/",
        dataset: { crumbPath: "/" },
        on: { click: () => void this.go("/") },
      }),
    ];
    let path = "";
    for (const part of parts) {
      path += `/${part}`;
      // Capture the path for this crumb: a closure over the loop variable
      // would always navigate to the last crumb, so clicks appeared dead.
      const crumbPath = path;
      nodes.push(h("span", { class: "files-crumb-sep", text: "›" }));
      nodes.push(
        h("button", {
          class: "files-crumb",
          text: part,
          dataset: { crumbPath },
          on: { click: () => void this.go(crumbPath) },
        }),
      );
    }
    replace(this.crumbs, ...nodes);
  }

  private toggleSort(sort: "name" | "size" | "modified"): void {
    if (this.sort === sort) this.sortAsc = !this.sortAsc;
    else {
      this.sort = sort;
      this.sortAsc = true;
    }
    this.renderList();
  }

  private toggleDual(): void {
    this.dual = !this.dual;
    this.root.classList.toggle("dual-pane", this.dual);
    if (this.dual && this.previewOpen) {
      this.previewOpen = false;
      this.previewToken += 1;
      this.root.classList.add("preview-hidden");
      try {
        localStorage.setItem("infinityos.domicile.files.preview", "0");
      } catch {
        // Storage is optional.
      }
    }
    try {
      localStorage.setItem("infinityos.domicile.files.dual", this.dual ? "1" : "0");
    } catch {
      // Storage is optional.
    }
    if (this.dual) {
      const target = this.dualPath !== "" ? this.dualPath : this.current || this.home;
      void this.goDual(target);
    }
  }

  private togglePreview(): void {
    const next = !this.previewOpen;
    if (next && this.dual) {
      this.dual = false;
      this.root.classList.remove("dual-pane");
      try {
        localStorage.setItem("infinityos.domicile.files.dual", "0");
      } catch {
        // Storage is optional.
      }
    }
    this.previewOpen = next;
    if (!this.previewOpen) this.previewToken += 1;
    this.root.classList.toggle("preview-hidden", !this.previewOpen);
    try {
      localStorage.setItem("infinityos.domicile.files.preview", this.previewOpen ? "1" : "0");
    } catch {
      // Storage is optional.
    }
    if (this.previewOpen) void this.renderPreview();
  }

  private toggleSidebar(): void {
    this.sidebarOpen = !this.sidebarOpen;
    this.sidebarCollapsed = false;
    this.root.classList.remove("sidebar-collapsed");
    this.root.classList.toggle("sidebar-hidden", !this.sidebarOpen);
    try {
      localStorage.setItem("infinityos.domicile.files.sidebar", this.sidebarOpen ? "1" : "0");
      localStorage.setItem("infinityos.domicile.files.sidebarCollapsed", "0");
    } catch {
      // Storage is optional.
    }
    this.syncSidebarToggle();
  }

  private applyIconZoom(): void {
    const zoom = Math.min(1.8, Math.max(0.7, this.iconZoom));
    this.iconZoom = zoom;
    this.root.style.setProperty("--files-icon-size", `${Math.round(34 * zoom)}px`);
    this.root.style.setProperty("--files-card-width", `${Math.round(118 * zoom)}px`);
  }

  private bindIconZoom(element: HTMLElement): void {
    element.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey && !event.metaKey) return;
        if (this.view !== "grid") return;
        event.preventDefault();
        const step = event.deltaY < 0 ? 0.1 : -0.1;
        this.iconZoom = Math.min(1.8, Math.max(0.7, this.iconZoom + step));
        this.applyIconZoom();
        try {
          localStorage.setItem("infinityos.domicile.files.iconZoom", String(this.iconZoom));
        } catch {
          // Storage is optional.
        }
        if (this.zoomNoticeTimer !== null) window.clearTimeout(this.zoomNoticeTimer);
        this.zoomNoticeTimer = window.setTimeout(() => {
          this.zoomNoticeTimer = null;
          this.options.notify(
            this.text.zoomHint.replace("{percent}", String(Math.round(this.iconZoom * 100))),
          );
        }, 350);
      },
      { passive: false },
    );
  }

  private toggleSidebarCollapsed(): void {
    if (!this.sidebarOpen) {
      this.sidebarOpen = true;
      this.root.classList.remove("sidebar-hidden");
    }
    this.sidebarCollapsed = !this.sidebarCollapsed;
    this.root.classList.toggle("sidebar-collapsed", this.sidebarCollapsed);
    try {
      localStorage.setItem("infinityos.domicile.files.sidebar", "1");
      localStorage.setItem(
        "infinityos.domicile.files.sidebarCollapsed",
        this.sidebarCollapsed ? "1" : "0",
      );
    } catch {
      // Storage is optional.
    }
    this.syncSidebarToggle();
  }

  private syncSidebarToggle(): void {
    const button = this.root.querySelector<HTMLElement>(".files-sidebar-toggle");
    if (button === null) return;
    replace(button, icon(this.sidebarCollapsed ? "chevronRight" : "chevronLeft", 14));
    const label = this.sidebarCollapsed ? this.text.expandSidebar : this.text.collapseSidebar;
    button.title = label;
    button.setAttribute("aria-label", label);
  }

  private setHidden(value: boolean): void {
    this.showHidden = value;
    this.root.querySelector<HTMLElement>('[data-toggle="hidden"]')?.classList.toggle("active", value);
    this.renderList();
  }

  private setSearchContent(value: boolean): void {
    this.searchContent = value;
    const button = this.root.querySelector<HTMLElement>('[data-toggle="content"]');
    if (button !== null) {
      button.classList.toggle("active", value);
      button.title = value ? this.text.searchContentHint : this.text.searchContent;
    }
  }

  private toggleView(): void {
    this.view = this.view === "list" ? "grid" : "list";
    try {
      localStorage.setItem("infinityos.domicile.files.view", this.view);
    } catch {
      // Storage is optional.
    }
    const button = this.root.querySelector<HTMLElement>(".files-view-toggle");
    if (button !== null) replace(button, icon(this.view === "list" ? "grid" : "layers", 16));
    this.renderList();
  }

  private showOverflowMenu(anchor: HTMLElement): void {
    this.closeMenus();
    const dualActive = this.dual && this.activePane === 2;
    const activePath = dualActive ? this.dualPath : this.current;
    const rect = anchor.getBoundingClientRect();
    const menu = h(
      "div",
      {
        class: "context-menu files-menu files-overflow-menu",
        style: {
          left: `${Math.max(8, rect.right - 252)}px`,
          top: `${rect.bottom + 6}px`,
        },
      },
      this.checkItem(this.text.dualPane, this.dual, () => this.toggleDual()),
      this.checkItem(this.text.previewPanel, this.previewOpen, () => this.togglePreview()),
      this.menuItem(
        this.sidebarOpen ? this.text.hideSidebar : this.text.showSidebar,
        () => this.toggleSidebar(),
      ),
      h("div", { class: "context-sep" }),
      this.checkItem(this.text.hidden, this.showHidden, () => this.setHidden(!this.showHidden)),
      this.checkItem(this.text.searchContent, this.searchContent, () => {
        this.setSearchContent(!this.searchContent);
        void this.runSearch();
      }),
      this.checkItem(this.text.gridView, this.view === "grid", () => this.toggleView()),
      this.checkItem(this.text.operations, this.operationsOpen, () => {
        this.operationsOpen = !this.operationsOpen;
        this.renderOperations();
      }),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.newTab, () => void this.newTab()),
      this.menuItem(this.text.selectAll, () => {
        if (dualActive) {
          for (const entry of this.visibleDualEntries()) this.dualSelection.add(entry.path);
          this.dualSelected = this.dualFirstSelected();
          this.renderDualList();
          return;
        }
        for (const entry of this.visibleEntries()) this.selection.add(entry.path);
        this.selected = this.firstSelected();
        this.renderList();
      }),
      this.menuItem(this.text.openTerminal, () => void this.options.run(["foot", "--working-directory", activePath])),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.refresh, () => {
        if (dualActive) void this.goDual(this.dualPath);
        else void this.go(this.current);
      }),
      this.menuItem(this.text.copyPath, () => void copyText(activePath)),
    );
    this.showMenu(menu);
  }

  private async goDual(path: string): Promise<void> {
    const target = path.startsWith("/") ? path : join(this.home, path);
    this.dualPath = target.replace(/\/+$/, "") || "/";
    const token = ++this.dualNavToken;
    const dir = this.dualPath;
    this.dualPathInput.value = this.dualPath;
    if (this.dualHistory[this.dualHistoryIndex] !== this.dualPath) {
      this.dualHistory = this.dualHistory.slice(0, this.dualHistoryIndex + 1);
      this.dualHistory.push(this.dualPath);
      this.dualHistoryIndex = this.dualHistory.length - 1;
    }
    this.dualSelected = null;
    this.dualSelection.clear();
    this.dualAnchor = null;
    replace(this.dualList, h("div", { class: "files-empty", text: this.text.loading }));
    this.renderDualCrumbs();
    try {
      const result = await this.options.domicile.files.readDir(dir);
      if (token !== this.dualNavToken) return;
      const raw = resultOr<DirEntryLike[]>(result, []);
      const entries = await Promise.all(
        raw.map(async (entry) => {
          const entryPath = join(dir, entry.name);
          let stat: StatLike = {};
          try {
            stat = resultOr<StatLike>(await this.options.domicile.files.stat(entryPath), {});
          } catch {
            // The entry may have vanished between readDir and stat.
          }
          return {
            name: entry.name,
            path: entryPath,
            directory: entry.fileType === 1 || stat.fileType === 1,
            size: typeof stat.size === "number" ? stat.size : 0,
            modifiedMs: stat.modifiedMs,
          };
        }),
      );
      if (token !== this.dualNavToken) return;
      this.dualEntries = entries;
      this.renderDualList();
    } catch {
      if (token !== this.dualNavToken) return;
      replace(this.dualList, h("div", { class: "files-empty", text: this.text.empty }));
      this.renderDualStatus();
    }
  }

  private renderDualCrumbs(): void {
    const parts = this.dualPath.split("/").filter(Boolean);
    const nodes: HTMLElement[] = [
      h("button", {
        class: "files-crumb",
        text: "/",
        dataset: { crumbPath: "/" },
        on: { click: () => void this.goDual("/") },
      }),
    ];
    let path = "";
    for (const part of parts) {
      path += `/${part}`;
      const crumbPath = path;
      nodes.push(h("span", { class: "files-crumb-sep", text: "›" }));
      nodes.push(
        h("button", {
          class: "files-crumb",
          text: part,
          dataset: { crumbPath },
          on: { click: () => void this.goDual(crumbPath) },
        }),
      );
    }
    replace(this.dualCrumbs, ...nodes);
  }

  private toggleDualSort(sort: "name" | "size" | "modified"): void {
    if (this.sort === sort) this.sortAsc = !this.sortAsc;
    else {
      this.sort = sort;
      this.sortAsc = true;
    }
    this.renderDualList();
  }

  private visibleDualEntries(): Entry[] {
    const entries = this.dualEntries.filter(
      (entry) => this.showHidden || !entry.name.startsWith("."),
    );
    entries.sort((first, second) => {
      if (first.directory !== second.directory) return first.directory ? -1 : 1;
      let value = 0;
      if (this.sort === "size") value = first.size - second.size;
      else if (this.sort === "modified") value = (first.modifiedMs ?? 0) - (second.modifiedMs ?? 0);
      else value = first.name.localeCompare(second.name);
      return this.sortAsc ? value : -value;
    });
    return entries;
  }

  private renderDualList(): void {
    const entries = this.visibleDualEntries();
    this.dualPane.querySelector<HTMLElement>(".files-head")?.classList.remove("grid-hidden");
    if (entries.length === 0) {
      replace(this.dualList, h("div", { class: "files-empty", text: this.text.empty }));
      this.renderDualStatus();
      return;
    }
    replace(
      this.dualList,
      ...entries.map((entry) => {
        const row = h(
          "div",
          { class: "files-row" },
          h("span", { class: "files-icon" }, icon(entry.directory ? "folder" : "file", 17)),
          h("span", { class: "files-name", text: entry.name }),
          h("span", { class: "files-size", text: entry.directory ? "—" : formatSize(entry.size) }),
          h("span", { class: "files-modified", text: formatDate(entry.modifiedMs) }),
        );
        this.bindDualEntry(row, entry, entries);
        return row;
      }),
    );
    this.renderDualStatus();
  }

  private bindDualEntry(element: HTMLElement, entry: Entry, visible: readonly Entry[]): void {
    element.dataset.path = entry.path;
    element.setAttribute("role", "option");
    element.setAttribute("aria-selected", this.dualSelection.has(entry.path) ? "true" : "false");
    element.classList.toggle("selected", this.dualSelection.has(entry.path));
    element.draggable = true;
    element.addEventListener("dragstart", (event) => {
      if (!this.dualSelection.has(entry.path)) {
        this.dualSelection.clear();
        this.dualSelection.add(entry.path);
        this.dualAnchor = entry.path;
        this.dualSelected = entry;
        for (const node of this.dualList.querySelectorAll<HTMLElement>(".files-row")) {
          const active = node.dataset.path === entry.path;
          node.classList.toggle("selected", active);
          node.setAttribute("aria-selected", active ? "true" : "false");
        }
      }
      const data = (event as DragEvent).dataTransfer;
      if (data === null) return;
      const paths = this.dualSelectedEntries().map((item) => item.path);
      data.effectAllowed = "copyMove";
      data.setData(FILES_MIME, JSON.stringify(paths));
      data.setData("text/plain", paths.join("\n"));
      data.setData(
        "text/uri-list",
        paths.map((path) => `file://${path.split("/").map(encodeURIComponent).join("/")}`).join("\r\n"),
      );
    });
    if (entry.directory) this.bindDrop(element, () => entry.path);
    element.addEventListener("click", (event) => this.selectDualEntry(entry, event, visible));
    element.addEventListener("dblclick", () => void this.openDualEntry(entry));
    element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!this.dualSelection.has(entry.path)) {
        this.dualSelection.clear();
        this.dualSelection.add(entry.path);
        this.dualAnchor = entry.path;
        this.dualSelected = entry;
      } else if (this.dualSelected === null) {
        this.dualSelected = entry;
      }
      this.activePane = 2;
      this.renderDualList();
      this.dualMenu(event);
    });
  }

  private selectDualEntry(entry: Entry, event: MouseEvent, visible: readonly Entry[]): void {
    this.activePane = 2;
    this.dualList.focus();
    const control = event.ctrlKey || event.metaKey;
    const shift = event.shiftKey;
    if (shift && this.dualAnchor !== null) {
      const anchor = visible.findIndex((item) => item.path === this.dualAnchor);
      const index = visible.findIndex((item) => item.path === entry.path);
      if (anchor >= 0 && index >= 0) {
        if (!control) this.dualSelection.clear();
        const start = Math.min(anchor, index);
        const end = Math.max(anchor, index);
        for (let position = start; position <= end; position += 1) {
          const item = visible[position];
          if (item !== undefined) this.dualSelection.add(item.path);
        }
        this.dualSelected = entry;
        this.renderDualList();
        return;
      }
    }
    if (control) {
      if (this.dualSelection.has(entry.path)) {
        this.dualSelection.delete(entry.path);
        if (this.dualSelected?.path === entry.path) this.dualSelected = this.dualFirstSelected();
      } else {
        this.dualSelection.add(entry.path);
        this.dualSelected = entry;
      }
      this.dualAnchor = entry.path;
    } else {
      this.dualSelection.clear();
      this.dualSelection.add(entry.path);
      this.dualSelected = entry;
      this.dualAnchor = entry.path;
    }
    this.renderDualList();
  }

  private dualFirstSelected(): Entry | null {
    return this.visibleDualEntries().find((entry) => this.dualSelection.has(entry.path)) ?? null;
  }

  private dualSelectedEntries(): Entry[] {
    return this.dualEntries.filter((entry) => this.dualSelection.has(entry.path));
  }

  private handleDualKey(event: KeyboardEvent): void {
    const control = event.ctrlKey || event.metaKey;
    const physical = /^Key([A-Z])$/.exec(event.code)?.[1];
    const letter = (physical ?? event.key).toLowerCase();
    if (
      event.key === "ArrowDown" ||
      event.key === "ArrowUp" ||
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "Home" ||
      event.key === "End" ||
      event.key === "PageDown" ||
      event.key === "PageUp"
    ) {
      event.preventDefault();
      this.moveDualSelection(event.key, event.shiftKey);
    } else if (event.key === "Delete") {
      event.preventDefault();
      void this.dualRemove(this.dualSelectedEntries(), event.shiftKey);
    } else if (event.key === "F2" && this.dualSelected !== null) {
      event.preventDefault();
      void this.dualRename(this.dualSelected);
    } else if (event.key === "Enter" && this.dualSelected !== null) {
      event.preventDefault();
      void this.openDualEntry(this.dualSelected);
    } else if (event.key === "F5") {
      event.preventDefault();
      void this.goDual(this.dualPath);
    } else if (event.key === "Escape") {
      if (this.dualSelection.size > 0) {
        this.dualSelection.clear();
        this.dualSelected = null;
        this.renderDualList();
      }
    } else if (event.key === "Backspace" && document.activeElement !== this.dualPathInput) {
      event.preventDefault();
      void this.goDual(parent(this.dualPath));
    } else if (control && letter === "l") {
      event.preventDefault();
      this.dualPathInput.focus();
      this.dualPathInput.select();
    } else if (control && letter === "a") {
      event.preventDefault();
      for (const entry of this.visibleDualEntries()) this.dualSelection.add(entry.path);
      this.dualSelected = this.dualFirstSelected();
      this.renderDualList();
    } else if (control && letter === "c") {
      event.preventDefault();
      this.dualCopySelection(false);
    } else if (control && letter === "x") {
      event.preventDefault();
      this.dualCopySelection(true);
    } else if (control && letter === "v") {
      event.preventDefault();
      this.dualPaste();
    }
  }

  private moveDualSelection(key: string, extend: boolean): void {
    const entries = this.visibleDualEntries();
    if (entries.length === 0) return;
    const current =
      this.dualSelected === null
        ? -1
        : entries.findIndex((entry) => entry.path === this.dualSelected?.path);
    const page = Math.max(1, Math.floor((this.dualList.clientHeight || 420) / 36));
    let index = current < 0 ? 0 : current;
    switch (key) {
      case "ArrowDown":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + 1);
        break;
      case "ArrowUp":
        index = Math.max(0, (current < 0 ? 0 : current) - 1);
        break;
      case "ArrowLeft":
        index = Math.max(0, (current < 0 ? 0 : current) - 1);
        break;
      case "ArrowRight":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + 1);
        break;
      case "Home":
        index = 0;
        break;
      case "End":
        index = entries.length - 1;
        break;
      case "PageUp":
        index = Math.max(0, (current < 0 ? 0 : current) - page);
        break;
      case "PageDown":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + page);
        break;
      default:
        return;
    }
    const target = entries[index];
    if (target === undefined) return;
    if (extend && this.dualAnchor !== null) {
      const anchor = entries.findIndex((entry) => entry.path === this.dualAnchor);
      if (anchor >= 0) {
        const [start, end] = anchor <= index ? [anchor, index] : [index, anchor];
        this.dualSelection = new Set(
          entries.slice(start, end + 1).map((entry) => entry.path),
        );
      } else {
        this.dualSelection = new Set([target.path]);
      }
    } else {
      this.dualSelection = new Set([target.path]);
      this.dualAnchor = target.path;
    }
    this.dualSelected = target;
    this.renderDualList();
    const node = [...this.dualList.querySelectorAll<HTMLElement>("[data-path]")].find(
      (element) => element.dataset.path === target.path,
    );
    node?.scrollIntoView({ block: "nearest" });
  }

  private dualCopySelection(cut: boolean): void {
    const entries = this.dualSelectedEntries();
    if (entries.length === 0) return;
    this.clipboard = { paths: entries.map((entry) => entry.path), cut };
    this.options.notify(cut ? this.text.cutDone : this.text.copied);
  }

  private dualPaste(): void {
    if (this.clipboard === null || this.clipboard.paths.length === 0) return;
    const clipboard = this.clipboard;
    this.enqueueTransfer(clipboard.paths, this.dualPath, !clipboard.cut);
    if (clipboard.cut) this.clipboard = null;
  }

  private async openDualEntry(entry: Entry): Promise<void> {
    if (entry.directory) {
      await this.goDual(entry.path);
      return;
    }
    if (WINDOWS_FILE.test(entry.name) && this.options.openWindows !== undefined) {
      this.options.openWindows(entry.path);
      return;
    }
    const ext = extensionOf(entry.name);
    const defaultKey = ext === "" ? "" : this.defaultApps[ext] ?? "";
    if (defaultKey !== "") {
      const app = (this.options.apps?.() ?? []).find((item) => item.key === defaultKey);
      if (app !== undefined) {
        this.launchApp(app, entry.path);
        return;
      }
    }
    if (this.options.openFile !== undefined) {
      this.options.openFile(entry.path);
      return;
    }
    await this.options.run(["xdg-open", entry.path]);
  }

  private dualMenu(event: MouseEvent): void {
    const entries = this.dualSelectedEntries();
    if (entries.length === 0) {
      this.dualEmptyMenu(event);
      return;
    }
    const single = entries.length === 1 ? entries[0] : undefined;
    this.closeMenus();
    const menu = h(
      "div",
      { class: "context-menu files-menu", style: { left: `${event.clientX}px`, top: `${event.clientY}px` } },
      single === undefined
        ? entries.every((entry) => !entry.directory)
          ? this.menuItem(this.text.openAll, () => this.openEntries(entries))
          : null
        : this.menuItem(this.text.open, () => void this.openDualEntry(single)),
      entries.length > 1 ? null : single === undefined ? null : this.menuItem(this.text.rename, () => void this.dualRename(single)),
      entries.length > 1 ? this.menuItem(this.text.batchRename, () => void this.dualRenameMany(entries)) : null,
      this.menuItem(this.text.moveToTrash, () => void this.dualRemove(entries, false), true),
      this.menuItem(this.text.deletePermanent, () => void this.dualRemove(entries, true), true),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.copy, () => this.dualCopySelection(false)),
      this.menuItem(this.text.cut, () => this.dualCopySelection(true)),
      this.menuItem(this.text.copyPath, () => void copyText(entries.map((entry) => entry.path).join("\n"))),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.properties, () => this.dualProperties(entries)),
    );
    this.showMenu(menu);
  }

  private dualEmptyMenu(event: MouseEvent): void {
    this.closeMenus();
    const menu = h(
      "div",
      { class: "context-menu files-menu", style: { left: `${event.clientX}px`, top: `${event.clientY}px` } },
      this.menuItem(this.text.newFolder, () => void this.dualCreateFolder()),
      this.menuItem(this.text.newFile, () => void this.dualCreateFile()),
      this.menuItem(this.text.pasteHere, () => this.dualPaste(), false, this.clipboard === null),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.selectAll, () => {
        for (const entry of this.visibleDualEntries()) this.dualSelection.add(entry.path);
        this.dualSelected = this.dualFirstSelected();
        this.renderDualList();
      }),
      this.menuItem(this.text.refresh, () => void this.goDual(this.dualPath)),
      this.menuItem(this.text.openTerminal, () => void this.options.run(["foot", "--working-directory", this.dualPath])),
      h("div", { class: "context-sep" }),
      ...this.sortMenuItems((sort) => this.toggleDualSort(sort), () => this.renderDualList()),
    );
    this.showMenu(menu);
  }

  private async dualCreateFolder(): Promise<void> {
    const dir = this.dualPath;
    const name = await this.prompt(this.text.newFolder, this.text.newFolderPrompt);
    if (name === null) return;
    const result = await this.runChecked(["mkdir", "-p", "--", join(dir, name)]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private async dualCreateFile(): Promise<void> {
    const dir = this.dualPath;
    const name = await this.prompt(this.text.newFile, this.text.newFilePrompt);
    if (name === null) return;
    const result = await this.runChecked(["touch", "--", join(dir, name)]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFileFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private async dualRename(entry: Entry): Promise<void> {
    const dir = this.dualPath;
    const name = await this.prompt(this.text.rename, this.text.renamePrompt, entry.name);
    if (name === null || name === entry.name) return;
    const result = await this.runChecked([
      "mv",
      "--",
      entry.path,
      join(parent(entry.path), name),
    ]);
    if (!result.ok) {
      this.options.notify(`${this.text.renameFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private async dualRenameMany(entries: readonly Entry[]): Promise<void> {
    const dir = this.dualPath;
    const pattern = await this.prompt(this.text.batchRename, this.text.batchRenamePrompt, "{name}");
    if (pattern === null) return;
    if (!pattern.includes("{name}") && !pattern.includes("{n}")) {
      this.options.notify(this.text.batchRenamePrompt);
      return;
    }
    const width = String(entries.length).length;
    const failures: string[] = [];
    let renamedCount = 0;
    for (const [index, entry] of entries.entries()) {
      const extension = /\.[^.]+$/.exec(entry.name)?.[0] ?? "";
      const stem = extension === "" ? entry.name : entry.name.slice(0, -extension.length);
      const renamed =
        pattern.replaceAll("{name}", stem).replaceAll("{n}", String(index + 1).padStart(width, "0")) + extension;
      if (renamed === entry.name || renamed.trim() === "") continue;
      const result = await this.runChecked([
        "mv",
        "--",
        entry.path,
        join(parent(entry.path), renamed),
      ]);
      if (result.ok) renamedCount += 1;
      else failures.push(`${entry.name}: ${result.output || this.text.error}`);
    }
    if (failures.length > 0) this.options.notify(`${this.text.batchRenameFailed}: ${failures.join("; ")}`);
    if (renamedCount === 0) return;
    this.changed();
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private async dualRemove(entries: readonly Entry[], permanent: boolean): Promise<void> {
    if (entries.length === 0) return;
    const dir = this.dualPath;
    const first = entries[0];
    const name = entries.length === 1 && first !== undefined ? first.name : String(entries.length);
    const confirmed = await this.options.confirm({
      title: permanent ? this.text.deletePermanent : this.text.moveToTrash,
      message: permanent
        ? entries.length === 1
          ? this.text.deleteConfirm.replace("{name}", name)
          : this.text.deleteManyConfirm.replace("{count}", name)
        : entries.length === 1
          ? this.text.trashConfirm.replace("{name}", name)
          : this.text.trashManyConfirm.replace("{count}", name),
      detail: permanent ? this.text.deleteMessage : this.text.trashMessage,
      confirmText: permanent ? this.text.deletePermanent : this.text.moveToTrash,
      cancelText: this.text.cancel,
      danger: true,
    });
    if (!confirmed) return;
    const paths = entries.map((entry) => entry.path);
    const result = permanent
      ? await this.runChecked(["rm", "-rf", "--", ...paths])
      : await this.runChecked(["gio", "trash", "--", ...paths]);
    if (!result.ok) {
      this.options.notify(
        `${permanent ? this.text.deleteFailed : this.text.trashFailed}: ${result.output || this.text.error}`,
      );
      return;
    }
    this.changed();
    if (this.dual && this.dualPath === dir) {
      this.dualSelection.clear();
      this.dualSelected = null;
      await this.goDual(dir);
    }
  }

  private dualProperties(entries: readonly Entry[]): void {
    const content = h("div", { class: "files-props" });
    const row = (label: string, value: string): void => {
      content.append(h("div", { text: `${label}: ${value}` }));
    };
    if (entries.length === 1) {
      const entry = entries[0];
      if (entry === undefined) return;
      row(this.text.path, entry.path);
      row(this.text.type, entry.directory ? this.text.folder : this.text.file);
      row(this.text.size, entry.directory ? "—" : formatSize(entry.size));
      row(this.text.modified, formatDate(entry.modifiedMs));
    } else {
      const total = entries.reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      row(this.text.items.replace("{count}", String(entries.length)), "");
      row(this.text.size, formatSize(total));
      row(this.text.path, entries.map((entry) => entry.path).join("\n"));
    }
    this.modal(this.text.properties, content, this.text.save, () => undefined, true);
  }

  private renderDualStatus(): void {
    const count = this.visibleDualEntries().length;
    if (this.dualSelection.size > 1) {
      const total = this.dualSelectedEntries().reduce(
        (sum, entry) => sum + (entry.directory ? 0 : entry.size),
        0,
      );
      this.dualStatus.textContent = `${this.text.selected.replace("{count}", String(this.dualSelection.size))} · ${formatSize(total)}`;
      return;
    }
    const selected = this.dualSelected;
    const suffix =
      selected === null
        ? ""
        : ` · ${selected.directory ? this.text.folder : this.text.file}${selected.directory ? "" : ` · ${formatSize(selected.size)}`}`;
    this.dualStatus.textContent = this.text.items.replace("{count}", String(count)) + suffix;
  }

  private async runSearch(): Promise<void> {
    const query = this.query;
    if (query === "") {
      this.searchResults = null;
      this.searchMatched = 0;
      this.renderList();
      return;
    }
    if (this.searchContent) {
      const token = ++this.searchToken;
      this.searchResults = null;
      this.renderList();
      try {
        const output = await this.options.run([
          "sh",
          "-c",
          `cd ${shq(this.current)} && timeout 20 grep -rIil -m 1 --exclude-dir=.git --exclude-dir=node_modules --exclude-dir=.cache -e ${shq(query)} . 2>/dev/null | head -200`,
        ]);
        if (token !== this.searchToken) return;
        const paths = output
          .split("\n")
          .map((line) => line.trim().replace(/^\.\//, ""))
          .filter((line) => line !== "");
        this.searchResults = paths.map((path) => ({
          name: baseName(path),
          path: join(this.current, path),
          directory: false,
          size: 0,
          modifiedMs: undefined,
        }));
        this.searchMatched = paths.length;
      } catch {
        if (token === this.searchToken) {
          this.searchResults = [];
          this.searchMatched = 0;
        }
      }
      if (token === this.searchToken) this.renderList();
      return;
    }
    const search = this.options.domicile.files.search;
    if (search === undefined) {
      this.searchResults = null;
      this.renderList();
      return;
    }
    const token = ++this.searchToken;
    this.searchResults = null;
    this.renderList();
    try {
      const result = await search(query);
      if (token !== this.searchToken) return;
      const data = resultOr<{ files?: readonly string[]; matched?: number }>(result, {});
      const files = Array.isArray(data.files) ? data.files : [];
      this.searchResults = files.map((path) => {
        const directory = path.endsWith("/");
        const clean = directory ? path.replace(/\/+$/, "") : path;
        return {
          name: baseName(clean),
          path: join(this.home, clean),
          directory,
          size: 0,
          modifiedMs: undefined,
        };
      });
      this.searchMatched = typeof data.matched === "number" ? data.matched : this.searchResults.length;
    } catch {
      if (token === this.searchToken) this.searchResults = null;
    }
    if (token === this.searchToken) this.renderList();
  }

  /** Move the file selection with the keyboard. */
  private moveSelection(key: string, extend: boolean): void {
    const entries = this.visibleEntries();
    if (entries.length === 0) return;
    const current =
      this.selected === null
        ? -1
        : entries.findIndex((entry) => entry.path === this.selected?.path);
    const columns =
      this.view === "grid"
        ? Math.max(
            1,
            getComputedStyle(this.list).gridTemplateColumns
              .split(" ")
              .filter((part) => part !== "").length,
          )
        : 1;
    const page = Math.max(1, Math.floor((this.list.clientHeight || 420) / 36));
    let index = current < 0 ? 0 : current;
    switch (key) {
      case "ArrowDown":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + columns);
        break;
      case "ArrowUp":
        index = Math.max(0, (current < 0 ? 0 : current) - columns);
        break;
      case "ArrowLeft":
        index = Math.max(0, (current < 0 ? 0 : current) - 1);
        break;
      case "ArrowRight":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + 1);
        break;
      case "Home":
        index = 0;
        break;
      case "End":
        index = entries.length - 1;
        break;
      case "PageUp":
        index = Math.max(0, (current < 0 ? 0 : current) - page);
        break;
      case "PageDown":
        index = Math.min(entries.length - 1, (current < 0 ? 0 : current) + page);
        break;
      default:
        return;
    }
    const target = entries[index];
    if (target === undefined) return;
    if (extend && this.anchorPath !== null) {
      const anchor = entries.findIndex((entry) => entry.path === this.anchorPath);
      if (anchor >= 0) {
        const [start, end] = anchor <= index ? [anchor, index] : [index, anchor];
        this.selection = new Set(entries.slice(start, end + 1).map((entry) => entry.path));
      } else {
        this.selection = new Set([target.path]);
      }
    } else {
      this.selection = new Set([target.path]);
      this.anchorPath = target.path;
    }
    this.selected = target;
    this.renderList();
    const node = [...this.list.querySelectorAll<HTMLElement>("[data-path]")].find(
      (element) => element.dataset.path === target.path,
    );
    node?.scrollIntoView({ block: "nearest" });
  }

  /** Give the file list the keyboard when the shell opens the window. */
  focus(): void {
    this.root.focus({ preventScroll: true });
  }

  private visibleEntries(): Entry[] {
    if (this.query !== "" && this.searchResults !== null) {
      return this.searchResults.filter(
        (entry) => this.showHidden || !entry.name.startsWith("."),
      );
    }
    const query = this.query;
    const entries = this.entries.filter(
      (entry) => (this.showHidden || !entry.name.startsWith(".")) && (query === "" || entry.name.toLowerCase().includes(query)),
    );
    entries.sort((first, second) => {
      if (first.directory !== second.directory) return first.directory ? -1 : 1;
      let value = 0;
      if (this.sort === "size") value = first.size - second.size;
      else if (this.sort === "modified") value = (first.modifiedMs ?? 0) - (second.modifiedMs ?? 0);
      else value = first.name.localeCompare(second.name);
      return this.sortAsc ? value : -value;
    });
    return entries;
  }

  private renderList(): void {
    const entries = this.visibleEntries();
    const grid = this.view === "grid";
    this.list.classList.toggle("grid", grid);
    this.root.querySelector<HTMLElement>(".files-head")?.classList.toggle("grid-hidden", grid);
    if (entries.length === 0) {
      replace(this.list, h("div", { class: "files-empty", text: this.text.empty }));
      this.renderStatus();
      this.renderPreview();
      return;
    }
    if (grid) {
      replace(
        this.list,
        ...entries.map((entry) => {
          const card = h(
            "div",
            { class: "files-card", attrs: { role: "option" } },
            h("span", { class: "files-card-icon" }, icon(entry.directory ? "folder" : "file", 34)),
            h("span", { class: "files-card-name", text: entry.name }),
            h("span", {
              class: "files-card-meta",
              text: entry.directory ? this.text.folder : formatSize(entry.size),
            }),
          );
          this.bindEntry(card, entry, entries);
          return card;
        }),
      );
    } else {
      replace(
        this.list,
        ...entries.map((entry) => {
          const row = h(
            "div",
            { class: "files-row" },
            h("span", { class: "files-icon" }, icon(entry.directory ? "folder" : "file", 17)),
            h("span", { class: "files-name", text: entry.name }),
            h("span", { class: "files-size", text: entry.directory ? "—" : formatSize(entry.size) }),
            h("span", { class: "files-modified", text: formatDate(entry.modifiedMs) }),
          );
          this.bindEntry(row, entry, entries);
          return row;
        }),
      );
    }
    for (const button of this.root.querySelectorAll<HTMLElement>(".files-place")) {
      button.classList.toggle("active", button.dataset.place === this.placeForPath(this.current));
    }
    this.renderStatus();
    this.renderPreview();
  }

  private bindEntry(element: HTMLElement, entry: Entry, visible: readonly Entry[]): void {
    element.dataset.path = entry.path;
    element.setAttribute("role", "option");
    element.setAttribute("aria-selected", this.selection.has(entry.path) ? "true" : "false");
    element.classList.toggle("selected", this.selection.has(entry.path));
    element.draggable = true;
    element.addEventListener("dragstart", (event) => {
      if (!this.selection.has(entry.path)) {
        this.selection.clear();
        this.selection.add(entry.path);
        this.anchorPath = entry.path;
        this.selected = entry;
        for (const node of this.list.querySelectorAll<HTMLElement>(".files-row, .files-card")) {
          const active = node.dataset.path === entry.path;
          node.classList.toggle("selected", active);
          node.setAttribute("aria-selected", active ? "true" : "false");
        }
      }
      const data = (event as DragEvent).dataTransfer;
      if (data === null) return;
      const paths = this.selectedEntries().map((item) => item.path);
      data.effectAllowed = "copyMove";
      data.setData(FILES_MIME, JSON.stringify(paths));
      data.setData("text/plain", paths.join("\n"));
      data.setData(
        "text/uri-list",
        paths.map((path) => `file://${path.split("/").map(encodeURIComponent).join("/")}`).join("\r\n"),
      );
    });
    if (entry.directory) this.bindDrop(element, () => entry.path);
    element.addEventListener("click", (event) => this.selectEntry(entry, event, visible));
    element.addEventListener("dblclick", () => void this.openEntry(entry));
    element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!this.selection.has(entry.path)) {
        this.selection.clear();
        this.selection.add(entry.path);
        this.anchorPath = entry.path;
        this.selected = entry;
      } else if (this.selected === null) {
        this.selected = entry;
      }
      this.renderList();
      this.menu(event);
    });
  }

  private selectEntry(entry: Entry, event: MouseEvent, visible: readonly Entry[]): void {
    this.list.focus();
    const control = event.ctrlKey || event.metaKey;
    const shift = event.shiftKey;
    if (shift && this.anchorPath !== null) {
      const anchor = visible.findIndex((item) => item.path === this.anchorPath);
      const index = visible.findIndex((item) => item.path === entry.path);
      if (anchor >= 0 && index >= 0) {
        if (!control) this.selection.clear();
        const start = Math.min(anchor, index);
        const end = Math.max(anchor, index);
        for (let position = start; position <= end; position += 1) {
          const item = visible[position];
          if (item !== undefined) this.selection.add(item.path);
        }
        this.selected = entry;
        this.renderList();
        return;
      }
    }
    if (control) {
      if (this.selection.has(entry.path)) {
        this.selection.delete(entry.path);
        if (this.selected?.path === entry.path) this.selected = this.firstSelected();
      } else {
        this.selection.add(entry.path);
        this.selected = entry;
      }
      this.anchorPath = entry.path;
    } else {
      this.selection.clear();
      this.selection.add(entry.path);
      this.selected = entry;
      this.anchorPath = entry.path;
    }
    this.renderList();
  }

  private firstSelected(): Entry | null {
    const entries = this.visibleEntries();
    return entries.find((entry) => this.selection.has(entry.path)) ?? null;
  }

  private selectedEntries(): Entry[] {
    const entries = this.query !== "" && this.searchResults !== null ? this.searchResults : this.entries;
    return entries.filter((entry) => this.selection.has(entry.path));
  }

  private copySelection(cut: boolean): void {
    const entries = this.selectedEntries();
    if (entries.length === 0) return;
    this.clipboard = { paths: entries.map((entry) => entry.path), cut };
    this.options.notify(cut ? this.text.cutDone : this.text.copied);
  }

  private placeForPath(path: string): string {
    if (path === this.home) return "home";
    if (path === this.home + "/Desktop") return "desktop";
    if (path === this.home + "/Documents") return "documents";
    if (path === this.home + "/Downloads") return "downloads";
    if (path === this.home + "/Pictures") return "pictures";
    if (path === this.home + "/Music") return "music";
    if (path === this.home + "/Videos") return "videos";
    if (path === this.trashDir || path.startsWith(`${this.trashDir}/`)) return "trash";
    if (path === "/") return "root";
    return "";
  }

  private renderStatus(): void {
    const count = this.visibleEntries().length;
    const shown = this.query !== "" && this.searchResults !== null ? this.searchMatched : count;
    if (this.selection.size > 1) {
      const total = this.selectedEntries().reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      this.status.textContent = `${this.text.selected.replace("{count}", String(this.selection.size))} · ${formatSize(total)}`;
      return;
    }
    const selected = this.selected;
    const suffix =
      selected === null
        ? ""
        : ` · ${selected.directory ? this.text.folder : this.text.file}${selected.directory ? "" : ` · ${formatSize(selected.size)}`}`;
    this.status.textContent = this.text.items.replace("{count}", String(shown)) + suffix;
  }

  private async renderPreview(): Promise<void> {
    const token = ++this.previewToken;
    if (!this.previewOpen) return;
    if (this.previewUrl !== null) {
      URL.revokeObjectURL(this.previewUrl);
      this.previewUrl = null;
    }
    if (this.selection.size > 1) {
      const entries = this.selectedEntries();
      const total = entries.reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      replace(
        this.preview,
        h("div", { class: "files-preview-title", text: this.text.preview }),
        h("strong", {
          class: "files-preview-name",
          text: this.text.selected.replace("{count}", String(this.selection.size)),
        }),
        h("div", { class: "files-preview-meta", text: formatSize(total) }),
        h(
          "div",
          { class: "files-preview-meta", text: entries.slice(0, 12).map((entry) => entry.name).join("\n") },
        ),
      );
      return;
    }
    const entry = this.selected;
    if (entry === null) {
      replace(this.preview, h("div", { class: "files-preview-empty", text: this.text.noPreview }));
      return;
    }
    const title = h("div", { class: "files-preview-title", text: this.text.preview });
    const name = h("strong", { class: "files-preview-name", text: entry.name });
    if (entry.directory) {
      replace(
        this.preview,
        title,
        name,
        h("div", { class: "files-preview-meta", text: `${this.text.folder} · ${formatDate(entry.modifiedMs)}` }),
        h("div", { class: "files-preview-meta", text: entry.path }),
      );
      return;
    }
    const meta = h("div", { class: "files-preview-meta", text: `${formatSize(entry.size)} · ${formatDate(entry.modifiedMs)}` });
    if (isImageName(entry.name)) {
      try {
        const result = await this.options.domicile.files.read(entry.path);
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        const bytes = resultOr<Uint8Array>(result, new Uint8Array());
        if (bytes.length > 0) {
          const blob = new Blob([bytes as unknown as BlobPart]);
          this.previewUrl = URL.createObjectURL(blob);
          replace(
            this.preview,
            title,
            name,
            h("img", { class: "files-preview-image", attrs: { src: this.previewUrl, alt: entry.name } }),
            meta,
          );
          return;
        }
      } catch {
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        // Fall through to the metadata view.
      }
    }
    if (isTextName(entry.name) && entry.size <= 256 * 1024) {
      try {
        const result = await this.options.domicile.files.readText(entry.path);
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        const text = resultOr<string>(result, "");
        replace(
          this.preview,
          title,
          name,
          h("pre", { class: "files-preview-text", text: text.slice(0, 12_000) }),
          meta,
        );
        return;
      } catch {
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        // Fall through.
      }
    }
    if (isPdfName(entry.name) && entry.size <= 20 * 1024 * 1024) {
      try {
        const result = await this.options.domicile.files.read(entry.path);
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        const bytes = resultOr<Uint8Array>(result, new Uint8Array());
        if (bytes.length > 0) {
          const blob = new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
          this.previewUrl = URL.createObjectURL(blob);
          replace(
            this.preview,
            title,
            name,
            h("embed", {
              class: "files-preview-pdf",
              attrs: { src: this.previewUrl, type: "application/pdf" },
            }),
            meta,
          );
          return;
        }
      } catch {
        if (token !== this.previewToken || this.selected?.path !== entry.path) return;
        // Fall through.
      }
    }
    if (token !== this.previewToken || this.selected?.path !== entry.path) return;
    replace(
      this.preview,
      title,
      name,
      h("div", { class: "files-preview-icon" }, icon("file", 42)),
      meta,
      h("div", { class: "files-preview-meta", text: entry.path }),
    );
  }

  private openEntries(entries: readonly Entry[]): void {
    const files = entries.filter((entry) => !entry.directory);
    if (files.length === 0) {
      const first = entries[0];
      if (first !== undefined) void this.openEntry(first);
      return;
    }
    if (files.length > 1 && this.options.openFiles !== undefined) {
      this.options.openFiles(files.map((entry) => entry.path));
      return;
    }
    void this.openEntry(files[0] as Entry);
  }

  private async openEntry(entry: Entry): Promise<void> {
    if (entry.directory) {
      await this.go(entry.path);
      return;
    }
    if (WINDOWS_FILE.test(entry.name) && this.options.openWindows !== undefined) {
      this.options.openWindows(entry.path);
      return;
    }
    const ext = extensionOf(entry.name);
    const defaultKey = ext === "" ? "" : this.defaultApps[ext] ?? "";
    if (defaultKey !== "") {
      const app = (this.options.apps?.() ?? []).find((item) => item.key === defaultKey);
      if (app !== undefined) {
        this.launchApp(app, entry.path);
        return;
      }
    }
    if (this.options.openFile !== undefined) {
      this.options.openFile(entry.path);
      return;
    }
    await this.options.run(["xdg-open", entry.path]);
  }

  private async rememberDefaultApp(app: AppOption, entry: Entry): Promise<void> {
    const ext = extensionOf(entry.name);
    if (ext === "") return;
    this.defaultApps[ext] = app.key;
    try {
      localStorage.setItem(
        "infinityos.domicile.files.defaults",
        JSON.stringify(this.defaultApps),
      );
    } catch {
      // Storage is optional.
    }
    try {
      const mime = (
        await this.options.run(["xdg-mime", "query", "filetype", entry.path])
      ).trim();
      if (mime !== "" && app.desktopId !== undefined && app.desktopId !== "") {
        await this.options.run(["xdg-mime", "default", app.desktopId, mime]);
      }
    } catch {
      // The local extension map still works if xdg-mime is unavailable.
    }
    this.options.notify(this.text.defaultRemembered.replace("{app}", app.name));
  }

  private openWith(entry: Entry): void {
    const apps = this.options.apps?.() ?? [];
    if (apps.length === 0) {
      this.options.notify(this.text.noApps);
      return;
    }
    const ext = extensionOf(entry.name);
    const search = h("input", {
      class: "files-search files-openwith-search",
      attrs: {
        type: "search",
        placeholder: this.text.searchPrograms,
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const list = h("div", {
      class: "files-openwith-list",
      attrs: { role: "listbox", "aria-label": this.text.openWithTitle },
    });
    let chosenKey = apps[0]?.key ?? "";
    const render = (): void => {
      const query = search.value.trim().toLowerCase();
      const filtered = apps.filter((app) => {
        if (query === "") return true;
        const haystack = `${app.name} ${app.key} ${(app.mimeTypes ?? []).join(" ")}`.toLowerCase();
        return haystack.includes(query);
      });
      if (!filtered.some((app) => app.key === chosenKey)) {
        chosenKey = filtered[0]?.key ?? "";
      }
      replace(
        list,
        ...filtered.map((app) => {
          const iconNode = app.iconUrl !== undefined && app.iconUrl !== ""
            ? h("img", { class: "files-openwith-icon", attrs: { src: app.iconUrl, alt: "" } })
            : h("span", { class: "files-openwith-icon" }, icon("apps", 20));
          const button = h(
            "button",
            {
              class: `files-openwith-app ${app.key === chosenKey ? "selected" : ""}`.trim(),
              attrs: {
                type: "button",
                role: "option",
                "aria-selected": app.key === chosenKey ? "true" : "false",
              },
              on: {
                click: () => {
                  chosenKey = app.key;
                  render();
                },
              },
            },
            iconNode,
            h("span", { class: "files-openwith-copy" },
              h("b", { text: app.name }),
              h("span", { text: app.key })),
          );
          return button;
        }),
      );
      if (filtered.length === 0) {
        list.append(h("p", { class: "files-hint", text: this.text.noApps }));
      }
    };
    const remember = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    const rememberRow = ext === ""
      ? null
      : h("label", { class: "files-openwith-remember" },
          remember,
          h("span", { text: this.text.alwaysOpen.replace("{ext}", ext) }));
    search.addEventListener("input", render);
    render();
    this.modal(
      this.text.openWithTitle,
      h("div", { class: "files-openwith" }, search, list, rememberRow),
      this.text.open,
      () => {
        const app = apps.find((item) => item.key === chosenKey);
        if (app === undefined) return;
        this.launchApp(app, entry.path);
        if (remember.checked) void this.rememberDefaultApp(app, entry);
      },
    );
    queueMicrotask(() => search.focus());
  }

  private launchApp(app: AppOption, path: string): void {
    if (this.options.openWith?.(app, path) === true) return;
    const command = app.command
      .map((argument) => argument.replace(/%[fFuU]/g, path))
      .filter((argument) => !/^%[a-zA-Z]$/.test(argument));
    if (!app.command.some((argument) => /%[fFuU]/.test(argument))) command.push(path);
    if (this.options.launch !== undefined) this.options.launch(command);
    else void this.options.run(command);
  }

  private async extract(entry: Entry): Promise<void> {
    const dir = this.current;
    const target = join(dir, archiveName(entry.name));
    const script = [
      `mkdir -p ${shq(target)}`,
      `(7z x -y -o${shq(target)} ${shq(entry.path)} >/dev/null` +
        ` || bsdtar -xf ${shq(entry.path)} -C ${shq(target)} >/dev/null` +
        ` || unzip -o ${shq(entry.path)} -d ${shq(target)} >/dev/null` +
        ` || tar -xf ${shq(entry.path)} -C ${shq(target)} >/dev/null)`,
    ].join(" ");
    let result = await this.runChecked(["sh", "-c", script]);
    if (!result.ok) {
      const password = await this.prompt(this.text.archivePassword, this.text.archivePasswordPrompt);
      if (password !== null && password !== "") {
        result = await this.runChecked([
          "sh",
          "-c",
          `7z x -y -p${shq(password)} -o${shq(target)} ${shq(entry.path)} >/dev/null`,
        ]);
      }
    }
    if (!result.ok) {
      const detail = result.output.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
      this.options.notify(`${this.text.extractFailed}${detail !== "" ? `: ${detail}` : ""}`);
      return;
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  private async checksum(entry: Entry): Promise<void> {
    const output = await this.options.run(["sha256sum", entry.path]);
    const hash = output.trim().split(/\s+/)[0] ?? "";
    if (hash === "") {
      this.options.notify(this.text.checksumFailed);
      return;
    }
    const value = await this.prompt(this.text.checksumTitle, entry.name, hash);
    if (value !== null) {
      try {
        await navigator.clipboard.writeText(hash);
        this.options.notify(this.text.copied);
      } catch {
        // The dialog already shows the hash; clipboard access is optional.
      }
    }
  }

  private async restoreEntries(entries: readonly Entry[]): Promise<void> {
    const dir = this.current;
    const errors: string[] = [];
    let restored = 0;
    for (const entry of entries) {
      const result = await this.runChecked(["gio", "trash", "--restore", entry.path]);
      if (result.ok) restored += 1;
      else errors.push(result.output || entry.name);
    }
    if (errors.length > 0) this.options.notify(`${this.text.restoreFailed}: ${errors.join("; ")}`);
    if (restored === 0) return;
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  private async compress(entries: readonly Entry[]): Promise<void> {
    if (entries.length === 0) return;
    const dir = this.current;
    const first = entries[0];
    const suggested = first === undefined ? "archive.tar.gz" : `${baseName(first.path)}.tar.gz`;
    let name = await this.prompt(this.text.compress, this.text.compressPrompt, suggested);
    if (name === null) return;
    name = name.trim();
    if (name === "") return;
    const lower = name.toLowerCase();
    const names = entries.map((entry) => shq(entry.name)).join(" ");
    let target = join(dir, name);
    let command: string;
    if (lower.endsWith(".zip")) {
      command = `7z a -tzip ${shq(target)} ${names} 2>&1`;
    } else if (lower.endsWith(".7z")) {
      command = `7z a -t7z ${shq(target)} ${names} 2>&1`;
    } else if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
      command = `tar -czf ${shq(target)} -C ${shq(dir)} ${names}`;
    } else if (lower.endsWith(".tar.xz") || lower.endsWith(".txz")) {
      command = `tar -cJf ${shq(target)} -C ${shq(dir)} ${names}`;
    } else if (lower.endsWith(".tar.zst") || lower.endsWith(".tzst")) {
      command = `tar --zstd -cf ${shq(target)} -C ${shq(dir)} ${names}`;
    } else if (lower.endsWith(".tar")) {
      command = `tar -cf ${shq(target)} -C ${shq(dir)} ${names}`;
    } else {
      name = `${name}.tar.gz`;
      target = join(dir, name);
      command = `tar -czf ${shq(target)} -C ${shq(dir)} ${names}`;
      this.options.notify(this.text.compressFormatFallback.replace("{name}", name));
    }
    const result = await this.runChecked(["sh", "-c", command]);
    if (!result.ok) {
      this.options.notify(`${this.text.compressFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  private menu(event: MouseEvent): void {
    const entries = this.selectedEntries();
    if (entries.length === 0) {
      this.emptyMenu(event);
      return;
    }
    const single = entries.length === 1 ? entries[0] : undefined;
    const inTrash = this.isTrash();
    this.closeMenus();
    const menu = h(
      "div",
      { class: "context-menu files-menu", style: { left: `${event.clientX}px`, top: `${event.clientY}px` } },
      single === undefined
        ? entries.every((entry) => !entry.directory)
          ? this.menuItem(this.text.openAll, () => this.openEntries(entries))
          : null
        : this.menuItem(this.text.open, () => void this.openEntry(single)),
      single === undefined || single.directory
        ? null
        : this.menuItem(this.text.openWith, () => this.openWith(single)),
      single === undefined || single.directory || !isArchiveName(single.name)
        ? null
        : this.menuItem(this.text.extractHere, () => void this.extract(single)),
      single === undefined || single.directory
        ? null
        : this.menuItem(this.text.checksum, () => void this.checksum(single)),
      single !== undefined && !inTrash && WINDOWS_FILE.test(single.name)
        ? this.menuItem(
            this.text.runWindows,
            () => this.options.openWindows?.(single.path),
          )
        : null,
      inTrash ? null : this.menuItem(this.text.compress, () => void this.compress(entries)),
      inTrash ? this.menuItem(this.text.restore, () => void this.restoreEntries(entries)) : null,
      single === undefined || !single.directory
        ? null
        : this.menuItem(
            this.favorites.includes(single.path) ? this.text.removeFavorite : this.text.addFavorite,
            () => this.toggleFavorite(single.path),
          ),
      entries.length > 1
        ? this.menuItem(this.text.batchRename, () => void this.renameMany(entries))
        : single === undefined
          ? null
          : this.menuItem(this.text.rename, () => void this.rename(single)),
      this.menuItem(
        inTrash ? this.text.deletePermanent : this.text.moveToTrash,
        () => void this.removeEntries(entries, inTrash),
        true,
      ),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.copy, () => this.copySelection(false)),
      this.menuItem(this.text.cut, () => this.copySelection(true)),
      this.menuItem(this.text.copyPath, () => void copyText(entries.map((entry) => entry.path).join("\n"))),
      inTrash
        ? null
        : this.menuItem(
            this.text.sendToDesktop,
            () => void this.sendToDesktop(entries),
            false,
            this.current === join(this.home, "Desktop") ||
              entries.every((entry) => parent(entry.path) === join(this.home, "Desktop")),
          ),
      single === undefined
        ? null
        : this.menuItem(
            this.text.openTerminal,
            () => void this.options.run(["foot", "--working-directory", single.directory ? single.path : this.current]),
          ),
      h("div", { class: "context-sep" }),
      ...this.sortMenuItems((sort) => this.toggleSort(sort), () => this.renderList()),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.properties, () => this.showProperties()),
    );
    this.showMenu(menu);
  }

  private sortMenuItems(
    applySort: (sort: "name" | "size" | "modified") => void,
    render: () => void,
  ): HTMLElement[] {
    return [
      h("div", { class: "context-label", text: this.text.sortBy }),
      this.checkItem(this.text.sortName, this.sort === "name", () => applySort("name")),
      this.checkItem(this.text.sortSize, this.sort === "size", () => applySort("size")),
      this.checkItem(this.text.sortModified, this.sort === "modified", () => applySort("modified")),
      this.menuItem(this.sortAsc ? this.text.sortDesc : this.text.sortAsc, () => {
        this.sortAsc = !this.sortAsc;
        render();
      }),
    ];
  }

  private emptyMenu(event: MouseEvent): void {
    this.closeMenus();
    const inTrash = this.isTrash();
    const menu = h(
      "div",
      { class: "context-menu files-menu", style: { left: `${event.clientX}px`, top: `${event.clientY}px` } },
      inTrash ? null : this.menuItem(this.text.newFolder, () => void this.createFolder()),
      inTrash ? null : this.menuItem(this.text.newFile, () => void this.createFile()),
      inTrash ? null : this.menuItem(this.text.pasteHere, () => void this.paste(), false, this.clipboard === null),
      inTrash ? null : h("div", { class: "context-sep" }),
      inTrash
        ? null
        : this.menuItem(
            this.favorites.includes(this.current) ? this.text.removeFavorite : this.text.addFavorite,
            () => this.toggleFavorite(this.current),
          ),
      this.menuItem(this.text.selectAll, () => {
        for (const entry of this.visibleEntries()) this.selection.add(entry.path);
        this.selected = this.firstSelected();
        this.renderList();
      }),
      this.menuItem(this.text.refresh, () => void this.go(this.current)),
      this.menuItem(this.text.openTerminal, () => void this.options.run(["foot", "--working-directory", this.current])),
      h("div", { class: "context-sep" }),
      ...this.sortMenuItems((sort) => this.toggleSort(sort), () => this.renderList()),
      inTrash ? h("div", { class: "context-sep" }) : null,
      inTrash ? this.menuItem(this.text.emptyTrash, () => void this.emptyTrash(), true) : null,
    );
    this.showMenu(menu);
  }

  private showMenu(menu: HTMLElement): void {
    this.closeMenus();
    this.root.append(menu);
    const desktop = document.querySelector(".desktop");
    if (desktop !== null && desktop !== this.root.parentElement) {
      desktop.append(menu);
    }
    const rect = menu.getBoundingClientRect();
    if (rect.right > window.innerWidth - 8) {
      menu.style.left = `${Math.max(8, window.innerWidth - rect.width - 8)}px`;
    }
    if (rect.bottom > window.innerHeight - 8) {
      menu.style.top = `${Math.max(8, window.innerHeight - rect.height - 8)}px`;
    }
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && menu.contains(event.target)) return;
      this.closeMenus();
    };
    this.menuCloser = close;
    document.addEventListener("pointerdown", close, true);
    menu.dataset.closer = "true";
  }

  private closeMenus(): void {
    document.querySelectorAll(".files-menu").forEach((node) => node.remove());
    if (this.menuCloser !== null) {
      document.removeEventListener("pointerdown", this.menuCloser, true);
      this.menuCloser = null;
    }
  }

  private menuItem(label: string, action: () => void, danger = false, disabled = false): HTMLElement {
    return h("button", {
      class: `context-item ${danger ? "danger" : ""} ${disabled ? "disabled" : ""}`.trim(),
      text: label,
      attrs: { type: "button", ...(disabled ? { disabled: true } : {}) },
      on: {
        click: () => {
          if (disabled) return;
          this.closeMenus();
          action();
        },
      },
    });
  }

  /** Menu row with a check mark for view and panel toggles. */
  private checkItem(
    label: string,
    checked: boolean,
    action: () => void,
    disabled = false,
  ): HTMLElement {
    return h(
      "button",
      {
        class: `context-item files-check ${checked ? "checked" : ""} ${disabled ? "disabled" : ""}`.trim(),
        attrs: {
          type: "button",
          role: "menuitemcheckbox",
          "aria-checked": checked ? "true" : "false",
          "aria-disabled": disabled ? "true" : "false",
          ...(disabled ? { disabled: true } : {}),
        },
        on: {
          click: () => {
            if (disabled) return;
            this.closeMenus();
            action();
          },
        },
      },
      h("span", { class: "files-check-mark" }, checked ? icon("check", 13) : null),
      h("span", { text: label }),
    );
  }

  private isTrash(): boolean {
    return this.current === this.trashDir || this.current.startsWith(`${this.trashDir}/`);
  }

  private showProperties(): void {
    const entries = this.selectedEntries();
    if (entries.length === 0) return;
    const content = h("div", { class: "files-props" });
    const row = (label: string, value: string): void => {
      content.append(h("div", { text: `${label}: ${value}` }));
    };
    if (entries.length === 1) {
      const entry = entries[0];
      if (entry === undefined) return;
      row(this.text.path, entry.path);
      row(this.text.type, entry.directory ? this.text.folder : this.text.file);
      row(this.text.size, entry.directory ? "—" : formatSize(entry.size));
      row(this.text.modified, formatDate(entry.modifiedMs));
      const permissions = h("div", { text: `${this.text.permissions}: …` });
      content.append(permissions);
      void this.options
        .run(["sh", "-c", `stat -c '%A %U:%G' ${shq(entry.path)} 2>/dev/null`])
        .then((text) => {
          if (text.trim() !== "") {
            permissions.textContent = `${this.text.permissions}: ${text.trim()}`;
          }
        });
    } else {
      const total = entries.reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      row(this.text.items.replace("{count}", String(entries.length)), "");
      row(this.text.size, formatSize(total));
      row(
        this.text.path,
        entries.map((entry) => entry.path).join("\n"),
      );
    }
    this.modal(this.text.properties, content, this.text.save, () => undefined, true);
  }

  private async createFolder(): Promise<void> {
    const dir = this.current;
    const name = await this.prompt(this.text.newFolder, this.text.newFolderPrompt);
    if (name === null) return;
    const path = join(dir, name);
    const result = await this.runChecked(["mkdir", "-p", "--", path]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  private async createFile(): Promise<void> {
    const dir = this.current;
    const name = await this.prompt(this.text.newFile, this.text.newFilePrompt);
    if (name === null) return;
    const path = join(dir, name);
    const result = await this.runChecked(["touch", "--", path]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFileFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  private async rename(entry: Entry): Promise<void> {
    const dir = this.current;
    const name = await this.prompt(this.text.rename, this.text.renamePrompt, entry.name);
    if (name === null || name === entry.name) return;
    const target = join(parent(entry.path), name);
    const result = await this.runChecked(["mv", "--", entry.path, target]);
    if (!result.ok) {
      this.options.notify(`${this.text.renameFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  /**
   * Renames every selected entry with one pattern. `{name}` is the original
   * file name without its extension and `{n}` is the 1-based position, padded
   * to the width of the selection. Extensions are kept unless the pattern
   * names one. A name is left alone when it would collide with itself.
   */
  private async renameMany(entries: readonly Entry[]): Promise<void> {
    if (entries.length === 0) return;
    if (entries.length === 1) {
      const only = entries[0];
      if (only !== undefined) await this.rename(only);
      return;
    }
    const dir = this.current;
    const pattern = await this.prompt(
      this.text.batchRename,
      this.text.batchRenamePrompt,
      "{name}",
    );
    if (pattern === null) return;
    if (!pattern.includes("{name}") && !pattern.includes("{n}")) {
      this.options.notify(this.text.batchRenamePrompt);
      return;
    }
    const width = String(entries.length).length;
    const failures: string[] = [];
    let renamedCount = 0;
    for (const [index, entry] of entries.entries()) {
      const extension = /\.[^.]+$/.exec(entry.name)?.[0] ?? "";
      const stem = extension === "" ? entry.name : entry.name.slice(0, -extension.length);
      const number = String(index + 1).padStart(width, "0");
      const renamed =
        pattern.replaceAll("{name}", stem).replaceAll("{n}", number) + extension;
      if (renamed === entry.name || renamed.trim() === "") continue;
      const target = join(parent(entry.path), renamed);
      const result = await this.runChecked(["mv", "--", entry.path, target]);
      if (result.ok) renamedCount += 1;
      else failures.push(`${entry.name}: ${result.output || this.text.error}`);
    }
    if (failures.length > 0) {
      this.options.notify(`${this.text.batchRenameFailed}: ${failures.join("; ")}`);
    }
    if (renamedCount === 0) return;
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  private async removeEntries(entries: readonly Entry[], permanent: boolean): Promise<void> {
    if (entries.length === 0) return;
    const dir = this.current;
    const forever = permanent || this.isTrash();
    const first = entries[0];
    const name = entries.length === 1 && first !== undefined ? first.name : String(entries.length);
    const message = forever
      ? entries.length === 1
        ? this.text.deleteConfirm.replace("{name}", name)
        : this.text.deleteManyConfirm.replace("{count}", name)
      : entries.length === 1
        ? this.text.trashConfirm.replace("{name}", name)
        : this.text.trashManyConfirm.replace("{count}", name);
    const confirmed = await this.options.confirm({
      title: forever ? this.text.deletePermanent : this.text.moveToTrash,
      message,
      detail: forever ? this.text.deleteMessage : this.text.trashMessage,
      confirmText: forever ? this.text.deletePermanent : this.text.moveToTrash,
      cancelText: this.text.cancel,
      danger: true,
    });
    if (!confirmed) return;

    const paths = entries.map((entry) => entry.path);
    let result: { ok: boolean; output: string };
    if (forever) {
      result = await this.runChecked(["rm", "-rf", "--", ...paths]);
    } else if (this.hasGio) {
      result = await this.runChecked(["gio", "trash", "--", ...paths]);
    } else {
      const stamp = Date.now();
      const commands = paths.map(
        (path, index) =>
          `mv -- ${shq(path)} ${shq(join(this.trashDir, `${stamp}-${index}-${baseName(path)}`))}`,
      );
      result = await this.runChecked([
        "sh",
        "-c",
        `mkdir -p ${shq(this.trashDir)} && ${commands.join(" && ")}`,
      ]);
    }
    if (!result.ok) {
      this.options.notify(
        `${forever ? this.text.deleteFailed : this.text.trashFailed}: ${result.output || this.text.error}`,
      );
      return;
    }
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  private async emptyTrash(): Promise<void> {
    const dir = this.current;
    const confirmed = await this.options.confirm({
      title: this.text.emptyTrash,
      message: this.text.emptyTrashConfirm,
      detail: this.text.emptyTrashMessage,
      confirmText: this.text.emptyTrash,
      cancelText: this.text.cancel,
      danger: true,
    });
    if (!confirmed) return;
    const result = await this.runChecked([
      "find",
      this.trashDir,
      "-mindepth",
      "1",
      "-delete",
    ]);
    if (!result.ok) {
      this.options.notify(`${this.text.deleteFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  private async paste(): Promise<void> {
    if (this.clipboard === null || this.clipboard.paths.length === 0) return;
    const clipboard = this.clipboard;
    this.enqueueTransfer(clipboard.paths, this.current, !clipboard.cut);
    if (clipboard.cut) this.clipboard = null;
  }

  /**
   * Copy selected entries to ~/Desktop with a unique name. This is the Files
   * side of the desktop integration; the desktop layer refreshes through the
   * onChanged callback supplied by the shell.
   */
  private async sendToDesktop(entries: readonly Entry[]): Promise<void> {
    if (entries.length === 0) return;
    const desktop = join(this.home, "Desktop");
    const prepared = await this.runChecked(["mkdir", "-p", "--", desktop]);
    if (!prepared.ok) {
      this.options.notify(`${this.text.pasteFailed}: ${prepared.output || this.text.error}`);
      return;
    }
    let done = 0;
    let failed = 0;
    const errors: string[] = [];
    for (const entry of entries) {
      if (parent(entry.path) === desktop) continue;
      if (desktop === entry.path || desktop.startsWith(`${entry.path}/`)) {
        failed += 1;
        continue;
      }
      const target = await this.uniqueTransferTarget(desktop, entry.name, entry.directory);
      const result = await this.runChecked(["cp", "-a", "--", entry.path, target]);
      if (result.ok) done += 1;
      else {
        failed += 1;
        if (result.output !== "") errors.push(result.output);
      }
    }
    if (done > 0) {
      this.options.notify(this.text.sentToDesktop.replace("{count}", String(done)));
    }
    if (failed > 0) {
      this.options.notify(`${this.text.pasteFailed}: ${errors.join("; ") || failed}`);
    }
    if (done > 0) this.options.onChanged?.();
  }

  private async uniqueTransferTarget(
    directory: string,
    name: string,
    isDirectory: boolean,
  ): Promise<string> {
    const extension = isDirectory ? "" : /\.[^.]+$/.exec(name)?.[0] ?? "";
    const stem = extension === "" ? name : name.slice(0, -extension.length);
    let candidate = join(directory, name);
    for (let index = 2; index < 1000; index += 1) {
      if (!(await this.pathExists(candidate))) return candidate;
      candidate = join(directory, `${stem} (${index})${extension}`);
    }
    return join(directory, `${stem} (${Date.now()})${extension}`);
  }

  private async pathExists(path: string): Promise<boolean> {
    const output = await this.options.run([
      "sh",
      "-c",
      `test -e ${shq(path)} && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  /**
   * Run a command and keep the engine's exit status and stderr. The regular
   * `run` option exposes stdout only, which made failed mutations look
   * successful when their diagnostics went to stderr.
   */
  private async runChecked(
    argv: readonly string[],
  ): Promise<{ ok: boolean; output: string }> {
    try {
      const result = await this.options.domicile.processes.run(argv);
      const ran = resultOr<{ code?: number; stdout?: string; stderr?: string }>(result, {});
      const known =
        typeof ran.code === "number" ||
        typeof ran.stdout === "string" ||
        typeof ran.stderr === "string";
      if (!known) return { ok: false, output: "" };
      const stdout = typeof ran.stdout === "string" ? ran.stdout : "";
      const stderr = typeof ran.stderr === "string" ? ran.stderr : "";
      const output = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
      // Preview and older hosts may not expose `code`; do not pretend a
      // reported result failed when only stdout is available.
      return { ok: typeof ran.code === "number" ? ran.code === 0 : true, output };
    } catch (error) {
      return {
        ok: false,
        output: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private changed(): void {
    this.options.onChanged?.();
  }

  private prompt(title: string, placeholder: string, value = ""): Promise<string | null> {
    return new Promise((resolve) => {
      const input = h("input", {
        class: "custom-app-search files-prompt-input",
        attrs: { type: "text", value, placeholder, spellcheck: "false" },
      }) as HTMLInputElement;
      this.modal(
        title,
        input,
        this.text.create,
        () => resolve(input.value.trim() === "" ? null : input.value.trim()),
        false,
        () => resolve(null),
      );
      input.focus();
      input.select();
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          const parentElement = input.closest(".modal-backdrop");
          parentElement?.querySelector<HTMLButtonElement>(".modal-confirm")?.click();
        }
      });
    });
  }

  private modal(
    title: string,
    content: HTMLElement,
    confirmText: string,
    onConfirm: () => void,
    readonly = false,
    onCancel?: () => void,
  ): void {
    const host = document.querySelector(".desktop") ?? document.body;
    const close = (): void => {
      backdrop.remove();
    };
    const cancel = h("button", {
      class: "secondary-button",
      text: this.text.cancel,
      on: {
        click: () => {
          close();
          onCancel?.();
        },
      },
    });
    const confirm = h("button", {
      class: "primary-button modal-confirm",
      text: confirmText,
      on: {
        click: () => {
          close();
          onConfirm();
        },
      },
    });
    const backdrop = h(
      "div",
      { class: "modal-backdrop files-modal" },
      h(
        "div",
        { class: "modal-card" },
        h("div", { class: "modal-copy" }, h("h2", { text: title })),
        h("div", { class: "files-modal-content" }, content),
        h("div", { class: "modal-actions" }, readonly ? cancel : cancel, readonly ? null : confirm),
      ),
    );
    backdrop.addEventListener("pointerdown", (event) => {
      if (event.target === backdrop) {
        close();
        onCancel?.();
      }
    });
    backdrop.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        close();
        onCancel?.();
      }
    });
    host.append(backdrop);
  }

  private back(): void {
    if (this.historyIndex <= 0) return;
    this.historyIndex -= 1;
    const target = this.history[this.historyIndex];
    if (target !== undefined) void this.go(target, false);
  }

  private forward(): void {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex += 1;
    const target = this.history[this.historyIndex];
    if (target !== undefined) void this.go(target, false);
  }
}

