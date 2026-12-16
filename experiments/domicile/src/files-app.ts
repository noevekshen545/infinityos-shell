import { copyText } from "./clipboard";
import { resultOr, type DomicileLike } from "./core";
import { h, icon, replace } from "./dom";
import {
  archiveCompressCandidates,
  archiveExtractCandidates,
  archiveListCandidates,
  archiveListingHasLinks,
  archiveListingPreview,
  archiveListingUnsafePaths,
  archiveListPaths,
  archiveLooksEncrypted,
  archivePathIsUnsafe,
  archiveStem,
  isArchiveName as isArchiveFile,
  normaliseArchiveName,
  type ArchiveCommand,
  type ArchiveTool,
  type ArchiveTools,
} from "./files-archive";
import {
  appendHistory,
  loadHistory,
  makeHistoryEntry,
  saveHistory,
  timestampLabel,
  type FileHistoryEntry,
  type FileHistoryKind,
} from "./files-history";
import {
  contentSearchCandidates,
  filenameSearchArgs,
  parseGrepOutput,
  parseNullList,
  parseRipgrepJson,
  pdfMatch,
  pdfSearchArgs,
  pdfTextArgs,
  relativeSearchLabel,
  searchScopeRoot,
  SEARCH_SCOPES,
  type SearchScope,
  type SearchTools,
} from "./files-search";
import { planTrashEntry, trashPaths as xdgTrashPaths, type TrashPaths } from "./files-trash";
import {
  EMPTY_NETWORK_SUPPORT,
  GVFS_PROBE_SCRIPT,
  NETWORK_PROTOCOLS,
  networkIsUnsupported,
  parseGvfsProbe,
  protocolLabel,
  supportedProtocols,
  type NetworkProtocol,
  type NetworkSupport,
} from "./files-network";
import {
  EMPTY_PREVIEW_TOOLS,
  VIDEO_STREAM_LIMIT,
  ffmpegThumbnailArgv,
  isOfficeName,
  isRawName,
  isVideoName,
  officeCommand,
  officeConvertArgv,
  officePreviewPath,
  rawPreviewCandidates,
  videoMime,
  type PreviewTools,
} from "./files-preview";
import {
  parseStatInfo,
  statInfoArgv,
  type FileStatInfo,
} from "./files-props";
import {
  dropDefaultAction,
  filterTransferSources,
  type TransferAction,
} from "./files-transfer";
import {
  clearJournal,
  compressAction,
  copyAction,
  createFileAction,
  createFolderAction,
  dropTrashActions,
  extractAction,
  isSafeAction,
  isSafeJournalPath,
  moveAction,
  pushBackRedo,
  pushBackUndo,
  pushUndo,
  renameAction,
  renamesAction,
  trashAction,
  type UndoAction,
  type UndoKind,
  type UndoStep,
} from "./files-undo";
import "./files-app.css";

/** Normalise an archive member path for browsing (forward slashes, no "./"). */
const normalizeArchivePath = (value: string): string => {
  let result = value.replace(/\\/g, "/");
  while (result.startsWith("./")) result = result.slice(2);
  result = result.replace(/^\/+/, "");
  return result.replace(/\/+$/, "");
};

const archiveParentDir = (cwd: string): string => {
  const index = cwd.lastIndexOf("/");
  return index <= 0 ? "" : cwd.slice(0, index);
};

type Lang = "ru" | "en";

type DirEntryLike = {
  name: string;
  fileType: number;
  /** Optional metadata from directory listing hosts (avoids one stat per row). */
  size?: number;
  modifiedMs?: number;
};
type StatLike = { fileType?: number; size?: number; modifiedMs?: number };

type Entry = {
  name: string;
  path: string;
  directory: boolean;
  size: number;
  modifiedMs: number | undefined;
  /** First matching line from a content search, shown below the file name. */
  snippet?: string;
  line?: number;
  /** Nearby lines from ripgrep, shown under the match. */
  context?: string[];
};

type AppOption = {
  key: string;
  name: string;
  command: readonly string[];
  iconUrl?: string;
  mimeTypes?: readonly string[];
  desktopId?: string;
};

type ArchiveApiEntry = {
  name?: unknown;
  norm?: unknown;
  size?: unknown;
  compressed?: unknown;
  dir?: unknown;
  mtime?: unknown;
  unsafe?: unknown;
  link?: unknown;
  encrypted?: unknown;
};

type ArchiveListResponse = {
  ok?: unknown;
  items?: unknown;
  count?: unknown;
  truncated?: unknown;
  format?: unknown;
  encrypted?: unknown;
  error?: unknown;
  capabilities?: unknown;
};

type ArchiveExtractResponse = {
  ok?: unknown;
  path?: unknown;
  error?: unknown;
  encrypted?: unknown;
  members?: unknown;
  count?: unknown;
};

type ArchiveApi = {
  list: (path: string, limit?: number) => Promise<ArchiveListResponse>;
  extract: (
    path: string,
    dest: string,
    options?: { members?: readonly string[]; password?: string },
  ) => Promise<ArchiveExtractResponse>;
};

type ArchiveViewItem = {
  /** Raw member name as stored in the archive (used for extraction). */
  name: string;
  /** Normalised forward-slash path without leading "./" (used in UI). */
  norm: string;
  size: number;
  dir: boolean;
  unsafe: boolean;
  link: boolean;
  mtime?: number;
};

type ArchiveBrowseEntry = {
  item: ArchiveViewItem;
  parent: boolean;
};

type ArchiveViewState = {
  archivePath: string;
  name: string;
  dir: string;
  format: string;
  items: ArchiveViewItem[];
  truncated: boolean;
  encrypted: boolean;
  supportsMembers: boolean;
  cwd: string;
  selected: Set<string>;
  loading: boolean;
  error: string;
  limit: number;
  busy: boolean;
};

type DiskRecord = {
  device?: string;
  name?: string;
  label?: string;
  mount?: string;
  fstype?: string;
  size?: number | string;
  percent?: number;
  mounted?: boolean;
  removable?: boolean;
  ejectable?: boolean;
  system?: boolean;
  hotplug?: boolean;
  rm?: boolean;
};

type DiskActionResult = { ok: boolean; mount?: string; error?: string };

type DisksApi = {
  list: () => Promise<DiskRecord[]>;
  mount: (device: string) => Promise<DiskActionResult>;
  unmount: (device: string) => Promise<DiskActionResult>;
  eject: (device: string) => Promise<DiskActionResult>;
};

type Options = {
  domicile: DomicileLike;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify: (message: string) => void;
  /** Optional host disk API (udisks2 + GVFS); falls back to lsblk + udisksctl. */
  disks?: DisksApi;
  /** Optional backend archive API (files.py); commands remain as a fallback. */
  archive?: ArchiveApi;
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
  /** Successful source -> target pairs, used by the undo journal. */
  completed: { source: string; target: string; replaced: boolean }[];
  finishedAt?: number;
};

type ConflictAction = "replace" | "skip" | "rename" | "cancel";
type QuickActionKey =
  | "open"
  | "copy"
  | "cut"
  | "paste"
  | "delete"
  | "rename"
  | "extract"
  | "compress"
  | "properties";

type QuickMenuItem = {
  key: QuickActionKey;
  label: string;
  iconName: string;
  danger?: boolean;
  disabled?: boolean;
  action: () => void;
};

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
  device: string;
  label: string;
  mountpoint: string;
  fstype: string;
  size: string;
  removable: boolean;
  mounted: boolean;
  ejectable: boolean;
  system: boolean;
  percent: number;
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
    eject: "Безопасно извлечь",
    mountFailed: "Не удалось смонтировать диск",
    unmountFailed: "Не удалось размонтировать диск",
    ejectFailed: "Не удалось извлечь диск",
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
    operationHistory: "История операций",
    operationHistoryEmpty: "История операций пока пуста.",
    clearHistory: "Очистить историю",
    historyCleared: "История операций очищена",
    keepOpen: "Оставить окно операций открытым",
    autoClose: "Закрывать окно после завершения",
    pin: "Закрепить",
    unpin: "Открепить",
    firstPane: "Первая панель",
    actions: "Действия",
    transferTitle: "Копировать или переместить?",
    transferMessage: "Элементов: {count}. Куда: {target}",
    transferCopy: "Копировать",
    transferMove: "Переместить",
    transferHint: "Ctrl при перетаскивании выбирает копирование.",
    searchScope: "Область поиска",
    searchScopeFolder: "Текущая папка",
    searchScopeFolderHint: "Включая все вложенные папки",
    searchScopeHome: "Домашняя папка",
    searchScopeDesktop: "Рабочий стол",
    searchScopeDownloads: "Загрузки",
    searchScopePc: "Весь компьютер",
    searchScopePcHint: "Корень файловой системы без /proc, /sys, /dev и /run",
    searchInside: "Искать в содержимом файлов",
    searchIncludePdf: "Включая PDF (pdftotext)",
    searchRunning: "Поиск…",
    searchCancel: "Отменить поиск",
    searchNoMatches: "Совпадений не найдено",
    searchResults: "Найдено файлов: {count}",
    searchToolUnavailable: "{tool} не найден: этот режим поиска недоступен.",
    searchContentHintShort: "Текст, код и PDF",
    searchPdfProgress: "Проверка PDF: {done} / {total}",
    undo: "Отменить",
    redo: "Повторить",
    nothingToUndo: "Нечего отменять",
    nothingToRedo: "Нечего повторять",
    undoDone: "Отменено: {action}",
    redoDone: "Повторено: {action}",
    undoFailed: "Не удалось отменить: {detail}",
    redoFailed: "Не удалось повторить: {detail}",
    undoConfirmTitle: "Отменить действие?",
    undoConfirmMessage: "Будут удалены созданные элементы: {count}. Продолжить?",
    undoConfirmDetail: "Копии, архивы и распакованные папки будут удалены.",
    undoUnsafe: "Это действие нельзя безопасно отменить.",
    undoDestinationBusy: "Назначение уже существует: {path}",
    undoTrashMissing: "Не удалось найти элемент в корзине: {path}",
    deleteNoUndo: "Удаление навсегда нельзя отменить. История отмены очищена.",
    openArchive: "Открыть архив",
    archiveContents: "Содержимое архива",
    archiveListFailed: "Не удалось прочитать список файлов архива",
    archivePasswordRequired: "Архив зашифрован. Введите пароль.",
    archiveExtracted: "Извлечено в «{target}»",
    archivePreviewHint: "Показан список файлов. Извлеките архив в текущую папку.",
    archiveUnsafe: "Архив содержит небезопасные пути и не был распакован.",
    archiveUnsafePaths: "Небезопасные пути: {paths}",
    archiveLinksUnsupported: "Архив содержит символические или жёсткие ссылки и не был распакован.",
    archiveExtracting: "Распаковка архива…",
    archiveCompressing: "Создание архива…",
    archiveProgress: "Обработано: {size}",
    archiveCancel: "Отменить операцию",
    archiveCancelled: "Операция с архивом отменена",
    archiveViewTitle: "Архив: {name}",
    archiveOpenFailed: "Не удалось открыть архив",
    archiveEmpty: "Архив пуст",
    archiveFolderEmpty: "В этой папке архива нет файлов",
    archiveRoot: "Корень архива",
    archiveUp: "На уровень выше",
    archiveExtractAll: "Извлечь всё",
    archiveExtractSelected: "Извлечь выбранное",
    archiveClose: "Закрыть архив",
    archiveTruncated: "Показаны первые {count} элементов — архив очень большой",
    archiveEntryUnsafe: "Небезопасный путь",
    archiveEntryLink: "Ссылка",
    archiveEntryOpen: "Открыть из архива",
    archiveEncryptedNotice: "Архив зашифрован — при извлечении потребуется пароль",
    archiveSelectedCount: "Выбрано: {count}",
    archiveExtractSelectedDone: "Извлечено элементов: {count} в «{target}»",
    archiveExtractNothing: "Выберите файлы в архиве",
    archiveTempFailed: "Не удалось подготовить файл из архива",
    archiveOpenEntryFailed: "Не удалось открыть файл из архива",
    archiveViewHint: "Двойной щелчок открывает файл из архива; Ctrl+колесо — масштаб иконок",
    historyKindCopy: "Копирование",
    historyKindMove: "Перемещение",
    historyKindTrash: "В корзину",
    historyKindDelete: "Удаление",
    historyKindEmptyTrash: "Очистка корзины",
    historyKindExtract: "Извлечение",
    historyKindCompress: "Архивация",
    historyKindRestore: "Восстановление",
    historyKindRename: "Переименование",
    historyKindCreate: "Создание",
    historyKindSendToDesktop: "На рабочий стол",
    historyResultOk: "Успешно",
    historyResultFailed: "Ошибка",
    historySources: "Источники",
    historyTarget: "Назначение",
    pasteQueued: "Добавлено в очередь: {count}",
    permissions: "Права и владелец",
    mode: "Режим",
    owner: "Владелец",
    group: "Группа",
    fileKind: "Тип файла",
    linkTarget: "Ссылка",
    readOnlyNote: "Только чтение: изменение прав и владельца не поддерживается.",
    previewVideoHint: "Встроенное видео недоступно — откройте файл во внешнем проигрывателе.",
    previewOfficeMissing: "Просмотр офисных документов требует LibreOffice.",
    previewRawMissing: "Просмотр RAW требует ImageMagick, dcraw или ufraw.",
    previewLoading: "Подготовка предпросмотра…",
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
    networkUnavailable: "В системе нет модулей GVfs для SMB, FTP, SFTP, DAV или NFS. Сетевые папки недоступны; обратитесь к администратору пакетов.",
    networkProtocolUnavailable: "{protocol} недоступен: соответствующий модуль GVfs не установлен.",
    networkSupportedProtocols: "Доступные протоколы: {list}",
    networkNone: "Нет доступных протоколов",
    dndExternalHint: "Перетаскивание между приложениями ограничено окном WebKit; используйте «Копировать» и «Вставить».",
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
    eject: "Safely eject",
    mountFailed: "Could not mount the disk",
    unmountFailed: "Could not unmount the disk",
    ejectFailed: "Could not eject the disk",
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
    operationHistory: "Operation history",
    operationHistoryEmpty: "No file operations yet.",
    clearHistory: "Clear history",
    historyCleared: "Operation history cleared",
    keepOpen: "Keep the operations window open",
    autoClose: "Close when operations finish",
    pin: "Pin",
    unpin: "Unpin",
    firstPane: "First pane",
    actions: "Actions",
    transferTitle: "Copy or move?",
    transferMessage: "{count} item(s). Destination: {target}",
    transferCopy: "Copy",
    transferMove: "Move",
    transferHint: "Hold Ctrl while dragging to preselect copy.",
    searchScope: "Search scope",
    searchScopeFolder: "Current folder",
    searchScopeFolderHint: "Including every subfolder",
    searchScopeHome: "Home folder",
    searchScopeDesktop: "Desktop",
    searchScopeDownloads: "Downloads",
    searchScopePc: "Whole PC",
    searchScopePcHint: "Filesystem root without /proc, /sys, /dev and /run",
    searchInside: "Search inside file contents",
    searchIncludePdf: "Include PDFs (pdftotext)",
    searchRunning: "Searching…",
    searchCancel: "Cancel search",
    searchNoMatches: "No matches found",
    searchResults: "Files found: {count}",
    searchToolUnavailable: "{tool} is not installed: this search mode is unavailable.",
    searchContentHintShort: "Text, code and PDF",
    searchPdfProgress: "Checking PDFs: {done} / {total}",
    undo: "Undo",
    redo: "Redo",
    nothingToUndo: "Nothing to undo",
    nothingToRedo: "Nothing to redo",
    undoDone: "Undid: {action}",
    redoDone: "Redid: {action}",
    undoFailed: "Could not undo: {detail}",
    redoFailed: "Could not redo: {detail}",
    undoConfirmTitle: "Undo this action?",
    undoConfirmMessage: "Created items will be removed: {count}. Continue?",
    undoConfirmDetail: "Copies, archives and extracted folders will be deleted.",
    undoUnsafe: "This action cannot be undone safely.",
    undoDestinationBusy: "The destination already exists: {path}",
    undoTrashMissing: "Could not find the item in Trash: {path}",
    deleteNoUndo: "Permanent delete cannot be undone. The undo history was cleared.",
    openArchive: "Open archive",
    archiveContents: "Archive contents",
    archiveListFailed: "Could not read the archive listing",
    archivePasswordRequired: "This archive is encrypted. Enter the password.",
    archiveExtracted: "Extracted to “{target}”",
    archivePreviewHint: "The archive listing is shown below. Extract it into the current folder.",
    archiveUnsafe: "The archive contains unsafe paths and was not extracted.",
    archiveUnsafePaths: "Unsafe paths: {paths}",
    archiveLinksUnsupported: "The archive contains symbolic or hard links and was not extracted.",
    archiveExtracting: "Extracting archive…",
    archiveCompressing: "Creating archive…",
    archiveProgress: "Processed: {size}",
    archiveCancel: "Cancel operation",
    archiveCancelled: "The archive operation was cancelled",
    archiveViewTitle: "Archive: {name}",
    archiveOpenFailed: "Could not open the archive",
    archiveEmpty: "The archive is empty",
    archiveFolderEmpty: "No files in this archive folder",
    archiveRoot: "Archive root",
    archiveUp: "Up one level",
    archiveExtractAll: "Extract all",
    archiveExtractSelected: "Extract selected",
    archiveClose: "Close archive",
    archiveTruncated: "Showing the first {count} entries — the archive is very large",
    archiveEntryUnsafe: "Unsafe path",
    archiveEntryLink: "Link",
    archiveEntryOpen: "Open from archive",
    archiveEncryptedNotice: "The archive is encrypted — a password is required to extract",
    archiveSelectedCount: "Selected: {count}",
    archiveExtractSelectedDone: "Extracted {count} item(s) to “{target}”",
    archiveExtractNothing: "Select files in the archive",
    archiveTempFailed: "Could not prepare the file from the archive",
    archiveOpenEntryFailed: "Could not open the file from the archive",
    archiveViewHint: "Double-click opens a file from the archive; Ctrl+wheel zooms icons",
    historyKindCopy: "Copy",
    historyKindMove: "Move",
    historyKindTrash: "Moved to Trash",
    historyKindDelete: "Permanent delete",
    historyKindEmptyTrash: "Emptied Trash",
    historyKindExtract: "Extract",
    historyKindCompress: "Create archive",
    historyKindRestore: "Restore",
    historyKindRename: "Rename",
    historyKindCreate: "Create",
    historyKindSendToDesktop: "Send to desktop",
    historyResultOk: "OK",
    historyResultFailed: "Failed",
    historySources: "Sources",
    historyTarget: "Target",
    pasteQueued: "Queued {count} item(s)",
    permissions: "Permissions and owner",
    mode: "Mode",
    owner: "Owner",
    group: "Group",
    fileKind: "File kind",
    linkTarget: "Link target",
    readOnlyNote: "Read-only: changing permissions or ownership is not supported.",
    previewVideoHint: "Inline video is unavailable — open the file in an external player.",
    previewOfficeMissing: "Office document preview requires LibreOffice.",
    previewRawMissing: "RAW preview requires ImageMagick, dcraw or ufraw.",
    previewLoading: "Preparing preview…",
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
    networkUnavailable: "No GVfs modules are installed for SMB, FTP, SFTP, DAV or NFS. Network folders are unavailable; ask the package administrator to install the matching gvfs package.",
    networkProtocolUnavailable: "{protocol} is unavailable: its GVfs module is not installed.",
    networkSupportedProtocols: "Available protocols: {list}",
    networkNone: "No protocols available",
    dndExternalHint: "Dragging between applications is limited by the WebKit window; use Copy and Paste instead.",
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

type SearchProcess = {
  stdout?: ReadableStream<Uint8Array>;
  stderr?: ReadableStream<Uint8Array>;
  exited?: Promise<unknown>;
  kill?: () => void;
};

const readTextStream = async (
  stream: ReadableStream<Uint8Array> | undefined,
): Promise<string> => {
  if (stream === undefined || typeof stream.getReader !== "function") return "";
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (chunk.value !== undefined) text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
};

const readBytesStream = async (
  stream: ReadableStream<Uint8Array> | undefined,
): Promise<Uint8Array> => {
  if (stream === undefined || typeof stream.getReader !== "function") return new Uint8Array();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (chunk.value !== undefined) {
      chunks.push(chunk.value);
      total += chunk.value.length;
    }
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
};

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

const isImageName = (name: string): boolean => /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i.test(name);
const isPdfName = (name: string): boolean => /\.pdf$/i.test(name);

const isArchiveName = (name: string): boolean => isArchiveFile(name);

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot).toLowerCase();
};

const archiveName = (name: string): string => archiveStem(name);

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
  private searchWrap!: HTMLElement;
  private searchPanel!: HTMLElement;
  private searchProgress!: HTMLElement;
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
  private searchScope: SearchScope = "folder";
  private searchPdf = true;
  private searchState: "idle" | "running" | "done" = "idle";
  private searchPdfDone = 0;
  private searchPdfTotal = 0;
  private searchScopeError = "";
  private searchCloser: ((event: PointerEvent) => void) | null = null;
  private readonly searchTools: SearchTools = { find: true, rg: false, grep: false, pdftotext: false };
  private searchProcess: { kill: () => void } | null = null;
  private archiveTools: ArchiveTools = {};
  private archiveJob: { kill: () => void } | null = null;
  private archiveCancel = false;
  private archiveBusy = false;
  private archiveView: ArchiveViewState | null = null;
  private archiveViewEl: HTMLElement | null = null;
  private archiveTempDirs: string[] = [];
  private archiveTempSeq = 0;
  private previewTools: PreviewTools = { ...EMPTY_PREVIEW_TOOLS };
  private previewTempSeq = 0;
  private toolsChecked = false;
  private toolCheckPromise: Promise<void> | null = null;
  private hasGio = true;
  private trashDir = "/home/infinity/.local/share/Trash/files";
  private trashInfoDir = "/home/infinity/.local/share/Trash/info";
  private favorites: string[] = [];
  private recent: string[] = [];
  private mounts: MountInfo[] = [];
  private mountsTimer: number | null = null;
  private mountsBusy = false;
  private mountsLoading = false;
  private mountsSignature = "";
  private mountsListenersBound = false;
  private mountsRefreshHandler: (() => void) | null = null;
  private operations: FileOperation[] = [];
  private operationBusy = false;
  private operationSeq = 0;
  private operationsOpen = false;
  private operationsPinned = false;
  private operationsCloseTimer: number | null = null;
  private operationHistory: FileHistoryEntry[] = [];
  private undoStack: UndoAction[] = [];
  private redoStack: UndoAction[] = [];
  private undoButton: HTMLButtonElement | null = null;
  private redoButton: HTMLButtonElement | null = null;
  private undoBusy = false;
  private actionCounts: Record<string, number> = {};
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
  private primaryCrumbs!: HTMLElement;
  private primaryStatus!: HTMLElement;
  private primaryPathInput!: HTMLInputElement;
  private dualPane!: HTMLElement;
  private activePane: 1 | 2 = 1;
  private menuCloser: ((event: PointerEvent) => void) | null = null;
  private speedLimit = 0;
  private servers: ServerEntry[] = [];
  private readonly serverPasswords = new Map<string, string>();
  private secretTool: boolean | undefined;
  private networkSupport: NetworkSupport | null = null;
  private networkCheckPromise: Promise<NetworkSupport> | null = null;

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
    if (this.operationsCloseTimer !== null) {
      window.clearTimeout(this.operationsCloseTimer);
      this.operationsCloseTimer = null;
    }
    // Stop the disks poll and detach the global refresh listeners; otherwise
    // every closed Files window kept polling `/filemanager/disks` (lsblk)
    // every 2 seconds forever.
    if (this.mountsTimer !== null) {
      window.clearInterval(this.mountsTimer);
      this.mountsTimer = null;
    }
    if (this.mountsRefreshHandler !== null) {
      document.removeEventListener("visibilitychange", this.mountsRefreshHandler);
      window.removeEventListener("focus", this.mountsRefreshHandler);
      this.mountsRefreshHandler = null;
    }
    this.mountsListenersBound = false;
    this.closeArchiveView();
    this.cleanupArchiveTempDirs();
    this.searchToken += 1;
    if (this.searchProcess !== null) {
      this.searchProcess.kill();
      this.searchProcess = null;
    }
    if (this.archiveJob !== null) {
      this.archiveCancel = true;
      this.archiveJob.kill();
      this.archiveJob = null;
    }
    this.navToken += 1;
    this.dualNavToken += 1;
    this.previewToken += 1;
    for (const operation of this.operations) {
      if (operation.state === "queued" || operation.state === "running") {
        operation.cancel = true;
      }
    }
    this.closeMenus();
    this.closeSearchPanel();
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
      const savedScope = localStorage.getItem("infinityos.domicile.files.searchScope");
      if (SEARCH_SCOPES.includes(savedScope as SearchScope)) {
        this.searchScope = savedScope as SearchScope;
      }
      this.searchContent = localStorage.getItem("infinityos.domicile.files.searchContent") === "1";
      this.searchPdf = localStorage.getItem("infinityos.domicile.files.searchPdf") !== "0";
      this.operationsPinned =
        localStorage.getItem("infinityos.domicile.files.operationsPinned") === "1";
      const counts = JSON.parse(
        localStorage.getItem("infinityos.domicile.files.actionCounts") ?? "{}",
      ) as unknown;
      if (counts !== null && typeof counts === "object") {
        for (const [key, value] of Object.entries(counts as Record<string, unknown>)) {
          if (typeof value === "number" && Number.isFinite(value) && value > 0) {
            this.actionCounts[key] = Math.round(value);
          }
        }
      }
      this.operationHistory = loadHistory(localStorage);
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
    this.bindIconZoom(this.root);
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
    const pinOperation = h(
      "button",
      {
        class: "files-op-close files-op-pin",
        attrs: {
          type: "button",
          "aria-label": this.text.keepOpen,
          title: this.text.keepOpen,
        },
        on: { click: () => this.toggleOperationsPinned() },
      },
      icon("pin", 12),
    );
    const historyButton = h(
      "button",
      {
        class: "files-op-close",
        attrs: {
          type: "button",
          "aria-label": this.text.operationHistory,
          title: this.text.operationHistory,
        },
        on: { click: () => this.showHistory() },
      },
      icon("clock", 12),
    );
    this.operationsPanel = h(
      "section",
      {
        class: "files-operations",
        attrs: { "aria-label": this.text.operations },
      },
      h(
        "div",
        { class: "files-operations-head" },
        h(
          "div",
          { class: "files-operations-title" },
          h("b", { text: this.text.operations }),
          h("span", { class: "files-op-speed-wrap" }, h("span", { text: this.text.speed }), this.speedSelect),
        ),
        h(
          "div",
          { class: "files-operations-actions" },
          pinOperation,
          historyButton,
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
      attrs: {
        type: "search",
        placeholder: this.text.search,
        spellcheck: "false",
        "aria-haspopup": "dialog",
        "aria-expanded": "false",
      },
    }) as HTMLInputElement;
    this.pathInput = h("input", {
      class: "files-path-input",
      attrs: { type: "text", spellcheck: "false" },
    }) as HTMLInputElement;
    this.searchWrap = h("div", { class: "files-search-wrap" }, this.search);
    this.searchPanel = this.buildSearchPanel();
    this.searchWrap.append(this.searchPanel);
    this.search.addEventListener("focus", () => this.openSearchPanel());
    this.search.addEventListener("click", () => this.openSearchPanel());
    this.search.addEventListener("input", () => {
      this.query = this.search.value.trim().toLowerCase();
      if (this.searchTimer !== null) window.clearTimeout(this.searchTimer);
      this.searchTimer = window.setTimeout(() => void this.runSearch(), 360);
    });
    this.search.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.closeSearchPanel();
        this.search.blur();
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (this.searchTimer !== null) {
          window.clearTimeout(this.searchTimer);
          this.searchTimer = null;
        }
        void this.runSearch();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        this.openSearchPanel();
        this.searchPanel.querySelector<HTMLElement>(".files-search-scope")?.focus();
      }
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
    const trash = xdgTrashPaths(this.home);
    this.trashDir = trash.files;
    this.trashInfoDir = trash.info;
    this.hasGio = (await this.options.run(["sh", "-c", "command -v gio >/dev/null 2>&1 && echo yes || echo no"])).trim() === "yes";
    let start = path ?? this.home;
    let pendingFile: Entry | null = null;
    // `infinity-open --app files /path/archive.zip` passes the archive itself
    // in ?path=.  Open its parent directory in the file list and show the
    // archive view instead of trying to list a regular file as a folder.
    if (path !== undefined && path !== "") {
      try {
        const info = resultOr<StatLike>(
          await this.options.domicile.files.stat(start),
          {},
        );
        if (info.fileType === 0) {
          pendingFile = {
            name: baseName(start),
            path: start,
            directory: false,
            size: typeof info.size === "number" ? info.size : 0,
            modifiedMs: info.modifiedMs,
          };
          start = parent(start) || "/";
        }
      } catch {
        // Not stat-able (missing path, permissions): keep it as a directory.
      }
    }
    this.tabs = [{ path: start, history: [], index: -1 }];
    this.activeTab = 0;
    this.searchState = "idle";
    await this.go(start);
    if (this.dual && this.dualPath === "") await this.goDual(start);
    this.renderTabs();
    void this.loadMounts();
    this.startMountsWatch();
    void this.checkTools();
    if (pendingFile !== null) {
      if (isArchiveName(pendingFile.name)) await this.openArchive(pendingFile, start);
      else await this.openEntry(pendingFile);
    }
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
    this.undoButton = this.toolButton("undo", this.text.undo, () => void this.undo()) as HTMLButtonElement;
    this.redoButton = this.toolButton("redo", this.text.redo, () => void this.redo()) as HTMLButtonElement;
    this.undoButton.classList.add("files-undo-toggle");
    this.redoButton.classList.add("files-redo-toggle");
    const newFolder = this.toolButton("plus", this.text.newFolder, () => this.createFolder());
    const paste = this.toolButton("paste", this.text.paste, () => this.paste());
    const more = this.toolButton("more", this.text.more, () => this.showOverflowMenu(more));
    more.classList.add("files-more-toggle");
    const toolbarNav = h(
      "div",
      { class: "files-toolbar-nav" },
      back,
      forward,
      up,
      home,
      this.undoButton,
      this.redoButton,
      this.pathInput,
    );
    const toolbar = h(
      "header",
      { class: "files-toolbar" },
      toolbarNav,
      this.searchWrap,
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
        on: { click: () => void this.showServers() },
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
    const dualBack = this.toolButton("chevronLeft", this.text.back, () => this.dualBack());
    const dualForward = this.toolButton("chevronRight", this.text.forward, () => this.dualForward());
    const dualUp = this.toolButton("arrowUp", this.text.up, () => void this.goDual(parent(this.dualPath)));
    const dualRefresh = this.toolButton("refresh", this.text.refresh, () => void this.goDual(this.dualPath || this.home));
    this.dualPane = h(
      "div",
      { class: "files-pane files-pane-secondary" },
      h(
        "div",
        { class: "files-dual-bar" },
        h("span", { class: "files-dual-title", text: this.text.secondPane }),
        dualBack,
        dualForward,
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
    this.primaryCrumbs = h("div", { class: "files-crumbs files-primary-crumbs" });
    this.primaryStatus = h("footer", { class: "files-status files-primary-status" });
    this.primaryPathInput = h("input", {
      class: "files-path-input files-dual-path",
      attrs: { type: "text", spellcheck: "false", placeholder: this.text.firstPane },
    }) as HTMLInputElement;
    this.primaryPathInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void this.go(this.primaryPathInput.value.trim() || this.home);
      }
    });
    const primaryBack = this.toolButton("chevronLeft", this.text.back, () => this.back());
    const primaryForward = this.toolButton("chevronRight", this.text.forward, () => this.forward());
    const primaryUp = this.toolButton("arrowUp", this.text.up, () => void this.go(parent(this.current)));
    const primaryRefresh = this.toolButton("refresh", this.text.refresh, () => void this.go(this.current));
    const primaryBar = h(
      "div",
      { class: "files-dual-bar files-primary-bar" },
      h("span", { class: "files-dual-title", text: this.text.firstPane }),
      primaryBack,
      primaryForward,
      primaryUp,
      primaryRefresh,
      this.primaryPathInput,
    );
    const primaryPane = h(
      "div",
      { class: "files-pane files-pane-primary" },
      primaryBar,
      this.primaryCrumbs,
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
      this.primaryStatus,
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
    this.syncUndoButtons();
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
        void this.transfer(paths, target(), event.ctrlKey, true);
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
      } else if (control && letter === "z") {
        event.preventDefault();
        if (event.shiftKey) void this.redo();
        else void this.undo();
      } else if (control && letter === "y") {
        event.preventDefault();
        void this.redo();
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

  private buildSearchPanel(): HTMLElement {
    this.searchPanel = h("div", {
      class: "files-search-panel",
      attrs: { role: "dialog", "aria-label": this.text.searchScope },
    });
    this.searchPanel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.closeSearchPanel();
        this.search.focus();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      const focusable = [
        ...this.searchPanel.querySelectorAll<HTMLElement>(
          "button:not([disabled]), input:not([disabled])",
        ),
      ];
      if (focusable.length === 0) return;
      event.preventDefault();
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const next =
        event.key === "ArrowDown"
          ? (index + 1 + focusable.length) % focusable.length
          : (index - 1 + focusable.length) % focusable.length;
      focusable[next]?.focus();
    });
    this.renderSearchPanel();
    return this.searchPanel;
  }

  private scopeLabel(scope: SearchScope): string {
    switch (scope) {
      case "folder":
        return this.text.searchScopeFolder;
      case "desktop":
        return this.text.searchScopeDesktop;
      case "downloads":
        return this.text.searchScopeDownloads;
      case "pc":
        return this.text.searchScopePc;
      default:
        return this.text.searchScopeHome;
    }
  }

  private scopeHint(scope: SearchScope): string {
    switch (scope) {
      case "folder":
        return this.text.searchScopeFolderHint;
      case "pc":
        return this.text.searchScopePcHint;
      case "home":
        return this.home;
      case "desktop":
        return join(this.home, "Desktop");
      default:
        return join(this.home, "Downloads");
    }
  }

  private setSearchScope(scope: SearchScope): void {
    this.searchScope = scope;
    try {
      localStorage.setItem("infinityos.domicile.files.searchScope", scope);
    } catch {
      // Storage is optional.
    }
    this.renderSearchPanel();
    if (this.query !== "") void this.runSearch();
  }

  private renderSearchPanel(): void {
    const scopeRows = SEARCH_SCOPES.map((scope) => {
      const active = scope === this.searchScope;
      return h(
        "button",
        {
          class: `files-search-scope ${active ? "active" : ""}`.trim(),
          attrs: {
            type: "button",
            role: "menuitemradio",
            "aria-checked": active ? "true" : "false",
          },
          on: { click: () => this.setSearchScope(scope) },
        },
        h("span", { class: "files-search-scope-dot" }, active ? icon("check", 11) : null),
        h(
          "span",
          { class: "files-search-scope-copy" },
          h("b", { text: this.scopeLabel(scope) }),
          h("span", { text: this.scopeHint(scope) }),
        ),
      );
    });
    const contentBox = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    contentBox.checked = this.searchContent;
    contentBox.addEventListener("change", () => {
      this.searchContent = contentBox.checked;
      try {
        localStorage.setItem(
          "infinityos.domicile.files.searchContent",
          this.searchContent ? "1" : "0",
        );
      } catch {
        // Storage is optional.
      }
      this.renderSearchPanel();
      if (this.query !== "") void this.runSearch();
    });
    const pdfBox = h("input", {
      class: "checkbox",
      attrs: { type: "checkbox" },
    }) as HTMLInputElement;
    pdfBox.checked = this.searchPdf;
    pdfBox.disabled = !this.searchContent || !this.searchTools.pdftotext;
    pdfBox.addEventListener("change", () => {
      this.searchPdf = pdfBox.checked;
      try {
        localStorage.setItem(
          "infinityos.domicile.files.searchPdf",
          this.searchPdf ? "1" : "0",
        );
      } catch {
        // Storage is optional.
      }
      this.renderSearchPanel();
      if (this.query !== "") void this.runSearch();
    });
    const hints: string[] = [];
    if (!this.searchTools.find) {
      hints.push(this.text.searchToolUnavailable.replace("{tool}", "find"));
    }
    if (this.searchContent && !this.searchTools.rg && !this.searchTools.grep) {
      hints.push(this.text.searchToolUnavailable.replace("{tool}", "rg / grep"));
    }
    if (this.searchContent && this.searchPdf && !this.searchTools.pdftotext) {
      hints.push(this.text.searchToolUnavailable.replace("{tool}", "pdftotext"));
    }
    this.searchProgress = h("div", {
      class: "files-search-status",
      attrs: { role: "status", "aria-live": "polite" },
    });
    replace(
      this.searchPanel,
      h(
        "div",
        { class: "files-search-panel-head" },
        h("b", { text: this.text.searchScope }),
        h(
          "button",
          {
            class: "files-search-panel-close",
            attrs: { type: "button", "aria-label": this.text.cancel, title: this.text.cancel },
            on: { click: () => this.closeSearchPanel() },
          },
          icon("close", 12),
        ),
      ),
      h("div", { class: "files-search-scopes", attrs: { role: "menu" } }, ...scopeRows),
      h(
        "div",
        { class: "files-search-options" },
        h("label", { class: "files-search-option" }, contentBox, h("span", { text: this.text.searchInside })),
        h(
          "label",
          { class: `files-search-option ${this.searchContent ? "" : "disabled"}`.trim() },
          pdfBox,
          h("span", { text: this.text.searchIncludePdf }),
        ),
      ),
      hints.length > 0
        ? h(
            "div",
            { class: "files-search-hints" },
            ...hints.map((hint) => h("p", { text: hint })),
          )
        : null,
      this.searchProgress,
    );
    this.updateSearchProgress();
  }

  private updateSearchProgress(): void {
    if (this.searchProgress === undefined) return;
    const scope = this.scopeLabel(this.searchScope);
    let text = "";
    if (this.searchState === "running") {
      text = `${this.text.searchRunning} · ${scope}`;
      if (this.searchPdfTotal > 0) {
        text += ` · ${this.text.searchPdfProgress
          .replace("{done}", String(this.searchPdfDone))
          .replace("{total}", String(this.searchPdfTotal))}`;
      }
    } else if (this.searchState === "done" && this.query !== "") {
      text =
        this.searchMatched > 0
          ? this.text.searchResults.replace("{count}", String(this.searchMatched))
          : this.text.searchNoMatches;
    } else if (this.searchContent) {
      text = this.text.searchContentHintShort;
    }
    const cancel =
      this.searchState === "running"
        ? h(
            "button",
            {
              class: "files-search-cancel",
              attrs: { type: "button" },
              text: this.text.searchCancel,
              on: { click: () => this.cancelSearch() },
            },
          )
        : null;
    replace(
      this.searchProgress,
      text !== "" ? h("span", { class: "files-search-status-text", text }) : null,
      cancel,
    );
  }

  private openSearchPanel(): void {
    if (!this.searchPanel.classList.contains("open")) {
      this.searchPanel.classList.add("open");
      this.search.setAttribute("aria-expanded", "true");
    }
    if (this.searchCloser === null) {
      this.searchCloser = (event: PointerEvent) => {
        const target = event.target;
        if (target instanceof Node && this.searchWrap.contains(target)) return;
        this.closeSearchPanel();
      };
      document.addEventListener("pointerdown", this.searchCloser, true);
    }
    void this.checkTools();
  }

  private closeSearchPanel(): void {
    this.searchPanel.classList.remove("open");
    this.search.setAttribute("aria-expanded", "false");
    if (this.searchCloser !== null) {
      document.removeEventListener("pointerdown", this.searchCloser, true);
      this.searchCloser = null;
    }
  }

  private cancelSearch(): void {
    this.searchToken += 1;
    if (this.searchProcess !== null) {
      try {
        this.searchProcess.kill();
      } catch {
        // The process may have exited between the click and the signal.
      }
      this.searchProcess = null;
    }
    this.searchState = "done";
    this.searchPdfTotal = 0;
    this.searchPdfDone = 0;
    if (this.searchResults === null) this.searchResults = [];
    this.searchMatched = this.searchResults.length;
    this.updateSearchProgress();
    this.renderList();
  }

  private async checkTools(): Promise<void> {
    if (this.toolsChecked) return;
    if (this.toolCheckPromise !== null) return this.toolCheckPromise;
    this.toolCheckPromise = (async () => {
      try {
        const names = [
          "find",
          "rg",
          "grep",
          "pdftotext",
          "7z",
          "bsdtar",
          "unzip",
          "tar",
          "unrar",
          "zip",
          "file-roller",
          "ark",
          "ffmpeg",
          "libreoffice",
          "soffice",
          "magick",
          "convert",
          "dcraw",
          "dcraw_emu",
          "ufraw-batch",
          "pdftoppm",
        ];
        const entries = await Promise.all(
          names.map(async (name) => [name, await this.hasTool(name)] as const),
        );
        const available = new Map(entries);
        this.searchTools.find = available.get("find") === true;
        this.searchTools.rg = available.get("rg") === true;
        this.searchTools.grep = available.get("grep") === true;
        this.searchTools.pdftotext = available.get("pdftotext") === true;
        this.archiveTools = {
          "7z": available.get("7z") === true,
          bsdtar: available.get("bsdtar") === true,
          unzip: available.get("unzip") === true,
          tar: available.get("tar") === true,
          unrar: available.get("unrar") === true,
          zip: available.get("zip") === true,
          "file-roller": available.get("file-roller") === true,
          ark: available.get("ark") === true,
        };
        this.previewTools = {
          ffmpeg: available.get("ffmpeg") === true,
          libreoffice: available.get("libreoffice") === true,
          soffice: available.get("soffice") === true,
          magick: available.get("magick") === true,
          convert: available.get("convert") === true,
          dcraw: available.get("dcraw") === true,
          dcraw_emu: available.get("dcraw_emu") === true,
          ufraw: available.get("ufraw-batch") === true,
          pdftoppm: available.get("pdftoppm") === true,
        };
        this.toolsChecked = true;
      } catch {
        // Keep the conservative defaults: filename search works, optional
        // tools stay marked unavailable until the next probe.
        this.searchTools.find = false;
        this.searchTools.rg = false;
        this.searchTools.grep = false;
        this.searchTools.pdftotext = false;
        this.previewTools = { ...EMPTY_PREVIEW_TOOLS };
      }
      this.renderSearchPanel();
    })().finally(() => {
      this.toolCheckPromise = null;
    });
    return this.toolCheckPromise;
  }

  private async hasTool(name: string): Promise<boolean> {
    if (!/^[a-z0-9.+-]+$/i.test(name)) return false;
    const output = await this.options.run([
      "sh",
      "-c",
      `command -v ${shq(name)} >/dev/null 2>&1 && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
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
      void this.transfer(paths, target(), event.ctrlKey, true);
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

  private async transfer(
    paths: readonly string[],
    target: string,
    copyIntent: boolean,
    ask = false,
  ): Promise<void> {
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
    const sources = filterTransferSources(paths, target, parent);
    if (sources.length === 0) return;
    let copy = copyIntent;
    if (ask) {
      const choice = await this.chooseTransfer(sources, target, dropDefaultAction(copyIntent));
      if (choice === "cancel") return;
      copy = choice === "copy";
      this.bumpAction(copy ? "copy" : "move");
    } else if (!copy) {
      const confirmed = await this.options.confirm({
        title: this.text.moveTitle,
        message: this.text.moveConfirm.replace("{count}", String(sources.length)),
        detail: this.text.moveMessage.replace("{target}", target),
        confirmText: this.text.moveTitle,
        cancelText: this.text.cancel,
      });
      if (!confirmed) return;
      this.bumpAction("move");
    }
    this.enqueueTransfer(sources, target, copy);
  }

  /** Copy / Move / Cancel chooser used for every drag-and-drop transfer. */
  private chooseTransfer(
    sources: readonly string[],
    target: string,
    defaultAction: TransferAction,
  ): Promise<"copy" | "move" | "cancel"> {
    return new Promise((resolve) => {
      let settled = false;
      const close = (choice: "copy" | "move" | "cancel"): void => {
        if (settled) return;
        settled = true;
        backdrop.remove();
        resolve(choice);
      };
      const actionButton = (
        label: string,
        iconName: string,
        choice: TransferAction,
        primary = false,
      ): HTMLElement =>
        h(
          "button",
          {
            class: `${primary ? "primary-button" : "secondary-button"} files-transfer-choice ${defaultAction === choice ? "suggested" : ""}`.trim(),
            attrs: { type: "button" },
            on: { click: () => close(choice) },
          },
          icon(iconName, 15),
          h("span", { text: label }),
        );
      const backdrop = h(
        "div",
        { class: "modal-backdrop files-modal files-transfer-backdrop" },
        h(
          "div",
          { class: "modal-card files-transfer" },
          h(
            "div",
            { class: "modal-copy" },
            h("h2", { text: this.text.transferTitle }),
          ),
          h("p", {
            text: this.text.transferMessage
              .replace("{count}", String(sources.length))
              .replace("{target}", target),
          }),
          sources.length === 1 && sources[0] !== undefined
            ? h("div", { class: "files-transfer-source", text: baseName(sources[0]) })
            : h(
                "div",
                { class: "files-transfer-source" },
                ...sources.slice(0, 6).map((source) => h("span", { text: baseName(source) })),
              ),
          h("p", { class: "files-transfer-hint", text: this.text.transferHint }),
          h(
            "div",
            { class: "modal-actions files-transfer-actions" },
            actionButton(this.text.transferCopy, "clipboard", "copy", defaultAction === "copy"),
            actionButton(this.text.transferMove, "restore", "move", defaultAction === "move"),
            h("button", {
              class: "secondary-button",
              text: this.text.cancel,
              attrs: { type: "button" },
              on: { click: () => close("cancel") },
            }),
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
      const suggested = backdrop.querySelector<HTMLElement>(".files-transfer-choice.suggested");
      queueMicrotask(() => suggested?.focus());
    });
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
      completed: [],
    });
    if (this.operationsCloseTimer !== null) {
      window.clearTimeout(this.operationsCloseTimer);
      this.operationsCloseTimer = null;
    }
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
          let replaced = false;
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
              replaced = true;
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
            operation.completed.push({ source, target, replaced });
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
        operation.finishedAt = Date.now();
        this.recordOperationHistory(operation);
        this.recordTransferUndo(operation);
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
        (item.target === this.current ||
          item.target === this.dualPath ||
          item.sources.some(
            (source) => parent(source) === this.current || parent(source) === this.dualPath,
          )),
    );
    if (touched) {
      await this.go(this.current);
      if (this.dual) await this.goDual(this.dualPath);
    }
    if (succeeded) this.changed();
    this.scheduleOperationsClose();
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
    const pin = this.operationsPanel.querySelector<HTMLElement>(".files-op-pin");
    if (pin !== null) {
      replace(pin, icon(this.operationsPinned ? "pinOff" : "pin", 12));
      pin.classList.toggle("active", this.operationsPinned);
      pin.title = this.operationsPinned ? this.text.autoClose : this.text.keepOpen;
      pin.setAttribute("aria-label", pin.title);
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

  private recordOperationHistory(operation: FileOperation): void {
    const cancelled = operation.state === "cancelled";
    const ok = operation.state === "done" && operation.failed === 0;
    const detail = [
      ok ? this.text.operationDone : cancelled ? this.text.operationCancelled : this.text.operationFailed.replace("{name}", String(operation.failed)),
      operation.done > 0 ? `${this.text.operationDone}: ${operation.done}` : "",
      operation.skipped > 0 ? `${this.text.skip}: ${operation.skipped}` : "",
    ]
      .filter((part) => part !== "")
      .join(" · ");
    this.recordHistory(operation.kind, operation.sources, {
      target: operation.target,
      ok,
      detail,
    });
  }

  private recordHistory(
    kind: FileHistoryKind,
    sources: readonly string[],
    options: { target?: string; ok?: boolean; detail?: string } = {},
  ): void {
    this.operationHistory = appendHistory(
      this.operationHistory,
      makeHistoryEntry(kind, sources, options),
    );
    saveHistory(localStorage, this.operationHistory);
  }

  private recordUndo(action: UndoAction): void {
    if (!isSafeAction(action, this.home)) return;
    const next = pushUndo(this.undoStack, action);
    this.undoStack = next.undo;
    this.redoStack = next.redo;
    this.syncUndoButtons();
  }

  private recordTransferUndo(operation: FileOperation): void {
    // A replaced destination cannot be restored by the inverse operation:
    // the old contents are already gone.  Leave those items out instead of
    // offering an Undo that would silently delete data.
    const completions = operation.completed.filter((item) => !item.replaced);
    if (completions.length === 0) return;
    const action =
      operation.kind === "copy"
        ? copyAction(completions)
        : moveAction(completions);
    this.recordUndo(action);
  }

  private undoKindLabel(kind: UndoKind): string {
    switch (kind) {
      case "copy":
        return this.text.historyKindCopy;
      case "move":
        return this.text.historyKindMove;
      case "rename":
        return this.text.historyKindRename;
      case "trash":
        return this.text.historyKindTrash;
      case "extract":
        return this.text.historyKindExtract;
      case "compress":
        return this.text.historyKindCompress;
      default:
        return this.text.historyKindCreate;
    }
  }

  private undoLabel(action: UndoAction | undefined): string {
    if (action === undefined) return "";
    const label = this.undoKindLabel(action.kind);
    const first = action.paths[0];
    return first === undefined ? label : `${label}: ${baseName(first)}`;
  }

  private syncUndoButtons(): void {
    const disabledUndo = this.undoStack.length === 0 || this.undoBusy;
    const disabledRedo = this.redoStack.length === 0 || this.undoBusy;
    const apply = (
      button: HTMLButtonElement | null,
      disabled: boolean,
      label: string,
      hint: string,
    ): void => {
      if (button === null) return;
      button.disabled = disabled;
      button.classList.toggle("disabled", disabled);
      button.title = disabled ? hint : `${label}: ${this.undoLabel(
        button === this.undoButton ? this.undoStack[0] : this.redoStack[0],
      )}`;
      button.setAttribute("aria-label", button.title);
    };
    apply(this.undoButton, disabledUndo, this.text.undo, this.text.nothingToUndo);
    apply(this.redoButton, disabledRedo, this.text.redo, this.text.nothingToRedo);
  }

  private clearUndoHistory(): void {
    const next = clearJournal();
    this.undoStack = next.undo;
    this.redoStack = next.redo;
    this.syncUndoButtons();
  }

  /** Undo only the newest action, and only when its inverse still applies. */
  private async undo(): Promise<void> {
    if (this.undoBusy) return;
    const action = this.undoStack[0];
    if (action === undefined) {
      this.options.notify(this.text.nothingToUndo);
      return;
    }
    if (action.destructiveUndo) {
      const confirmed = await this.options.confirm({
        title: this.text.undoConfirmTitle,
        message: this.text.undoConfirmMessage.replace(
          "{count}",
          String(action.paths.length),
        ),
        detail: this.text.undoConfirmDetail,
        confirmText: this.text.undo,
        cancelText: this.text.cancel,
        danger: true,
      });
      if (!confirmed) return;
    }
    this.undoBusy = true;
    this.syncUndoButtons();
    try {
      let result: { ok: boolean; detail?: string };
      try {
        result = await this.applyUndoSteps(action.undoSteps);
      } catch (error) {
        result = {
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      if (!result.ok) {
        this.options.notify(
          `${this.text.undoFailed.replace("{detail}", result.detail ?? this.text.error)}`,
        );
        return;
      }
      this.undoStack = this.undoStack.slice(1);
      this.redoStack = pushBackRedo(this.redoStack, action);
      this.options.notify(
        this.text.undoDone.replace("{action}", this.undoLabel(action)),
      );
      await this.refreshAfterUndo();
    } finally {
      this.undoBusy = false;
      this.syncUndoButtons();
    }
  }

  private async redo(): Promise<void> {
    if (this.undoBusy) return;
    const action = this.redoStack[0];
    if (action === undefined) {
      this.options.notify(this.text.nothingToRedo);
      return;
    }
    this.undoBusy = true;
    this.syncUndoButtons();
    try {
      let result: { ok: boolean; detail?: string };
      try {
        result = await this.applyUndoSteps(action.redoSteps);
      } catch (error) {
        result = {
          ok: false,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      if (!result.ok) {
        this.options.notify(
          `${this.text.redoFailed.replace("{detail}", result.detail ?? this.text.error)}`,
        );
        return;
      }
      this.redoStack = this.redoStack.slice(1);
      this.undoStack = pushBackUndo(this.undoStack, action);
      this.options.notify(
        this.text.redoDone.replace("{action}", this.undoLabel(action)),
      );
      await this.refreshAfterUndo();
    } finally {
      this.undoBusy = false;
      this.syncUndoButtons();
    }
  }

  /**
   * Check every destination before touching the disk. A failed step midway
   * would leave the journal describing a half-applied action, so the common
   * collisions are rejected up front.
   */
  private async applyUndoSteps(
    steps: readonly UndoStep[],
  ): Promise<{ ok: boolean; detail?: string }> {
    for (const step of steps) {
      if (step.op === "move" || step.op === "copy") {
        if (!this.isSafeUndoPath(step.from) || !this.isSafeUndoPath(step.to)) {
          return { ok: false, detail: this.text.undoUnsafe };
        }
        if (step.from === step.to) continue;
        if (!(await this.pathExists(step.from))) {
          return { ok: false, detail: this.text.undoTrashMissing.replace("{path}", step.from) };
        }
        if (await this.pathExists(step.to)) {
          return {
            ok: false,
            detail: this.text.undoDestinationBusy.replace("{path}", step.to),
          };
        }
      } else if (step.op === "remove" || step.op === "rmdir") {
        if (!this.isSafeUndoPath(step.path)) {
          return { ok: false, detail: this.text.undoUnsafe };
        }
      } else if (step.op === "mkdir" || step.op === "touch") {
        if (!this.isSafeUndoPath(step.path)) {
          return { ok: false, detail: this.text.undoUnsafe };
        }
        if (await this.pathExists(step.path)) {
          return {
            ok: false,
            detail: this.text.undoDestinationBusy.replace("{path}", step.path),
          };
        }
      } else if (step.op === "restoreTrash") {
        if (!this.isSafeUndoPath(step.path)) {
          return { ok: false, detail: this.text.undoUnsafe };
        }
      }
    }
    for (const step of steps) {
      const result = await this.runUndoStep(step);
      if (!result.ok) return result;
    }
    return { ok: true };
  }

  private isSafeUndoPath(path: string): boolean {
    return isSafeJournalPath(path, this.home);
  }

  private async runUndoStep(step: UndoStep): Promise<{ ok: boolean; detail?: string }> {
    switch (step.op) {
      case "move": {
        if (!(await this.pathExists(step.from))) return { ok: true };
        if (await this.pathExists(step.to)) {
          return {
            ok: false,
            detail: this.text.undoDestinationBusy.replace("{path}", step.to),
          };
        }
        const result = await this.runChecked(["mv", "--", step.from, step.to]);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "copy": {
        if (!(await this.pathExists(step.from))) {
          return { ok: false, detail: this.text.undoTrashMissing.replace("{path}", step.from) };
        }
        if (await this.pathExists(step.to)) {
          return {
            ok: false,
            detail: this.text.undoDestinationBusy.replace("{path}", step.to),
          };
        }
        const result = await this.runChecked(["cp", "-a", "--", step.from, step.to]);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "remove": {
        if (!(await this.pathExists(step.path))) return { ok: true };
        const argv = step.recursive
          ? ["rm", "-rf", "--", step.path]
          : ["rm", "-f", "--", step.path];
        const result = await this.runChecked(argv);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "rmdir": {
        if (!(await this.pathExists(step.path))) return { ok: true };
        const result = await this.runChecked(["rmdir", "--", step.path]);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "mkdir": {
        const result = await this.runChecked(["mkdir", "-p", "--", step.path]);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "touch": {
        const result = await this.runChecked(["touch", "--", step.path]);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
      case "trash": {
        const result = await this.trashWithFallback([step.path]);
        return result.done > 0 ? { ok: true } : { ok: false, detail: result.output };
      }
      case "restoreTrash":
        return this.restoreTrashOriginal(step.path);
      case "run": {
        const result = await this.runChecked(step.argv, step.cwd);
        return result.ok ? { ok: true } : { ok: false, detail: result.output };
      }
    }
  }

  private async refreshAfterUndo(): Promise<void> {
    try {
      const currentExists =
        this.current !== "" && (await this.pathExists(this.current));
      await this.go(currentExists ? this.current : this.home);
      if (this.dual) {
        const dualExists = this.dualPath !== "" && (await this.pathExists(this.dualPath));
        await this.goDual(dualExists ? this.dualPath : this.home);
      }
      this.changed();
    } catch {
      // The journal entry is already committed; a refresh failure must not
      // turn a successful undo into an error notification.
    }
  }

  /**
   * Restore one original path from the home Trash. GIO may have picked the
   * trash name, so look it up through the `.trashinfo` Path field instead of
   * assuming the original basename. Files on another mount have a top-level
   * Trash and are intentionally not guessed at here.
   */
  private async restoreTrashOriginal(
    original: string,
  ): Promise<{ ok: boolean; detail?: string }> {
    const found = await this.findTrashEntry(original);
    if (found === null) {
      return {
        ok: false,
        detail: this.text.undoTrashMissing.replace("{path}", original),
      };
    }
    const trashPath = join(this.trashDir, found.name);
    let destination = original;
    if (await this.pathExists(destination)) {
      destination = await this.uniqueTransferTarget(
        parent(original),
        baseName(original),
        await this.isDirectory(trashPath),
      );
    }
    if (this.hasGio) {
      const restored = await this.runChecked(["gio", "trash", "--restore", trashPath]);
      if (restored.ok) return { ok: true };
    }
    const moved = await this.runChecked(["mv", "--", trashPath, destination]);
    if (!moved.ok) return { ok: false, detail: moved.output };
    await this.runChecked(["rm", "-f", "--", found.infoPath]);
    return { ok: true };
  }

  private async findTrashEntry(
    original: string,
  ): Promise<{ name: string; infoPath: string } | null> {
    const output = await this.options.run([
      "sh",
      "-c",
      `find ${shq(this.trashInfoDir)} -maxdepth 1 -name '*.trashinfo' -print0 2>/dev/null`,
    ]);
    for (const infoPath of parseNullList(output, 800)) {
      const info = resultOr<string>(
        await this.options.domicile.files.readText(infoPath),
        "",
      );
      const encoded = /^Path=(.+)$/m.exec(info)?.[1]?.trim() ?? "";
      if (encoded === "") continue;
      const decoded = encoded
        .split("/")
        .map((segment) => {
          try {
            return decodeURIComponent(segment);
          } catch {
            return segment;
          }
        })
        .join("/");
      if (decoded === original) {
        return {
          name: baseName(infoPath).replace(/\.trashinfo$/, ""),
          infoPath,
        };
      }
    }
    return null;
  }

  private historyKindLabel(kind: FileHistoryKind): string {
    switch (kind) {
      case "copy":
        return this.text.historyKindCopy;
      case "move":
        return this.text.historyKindMove;
      case "trash":
        return this.text.historyKindTrash;
      case "delete":
        return this.text.historyKindDelete;
      case "emptyTrash":
        return this.text.historyKindEmptyTrash;
      case "extract":
        return this.text.historyKindExtract;
      case "compress":
        return this.text.historyKindCompress;
      case "restore":
        return this.text.historyKindRestore;
      case "rename":
        return this.text.historyKindRename;
      case "create":
        return this.text.historyKindCreate;
      default:
        return this.text.historyKindSendToDesktop;
    }
  }

  private showHistory(): void {
    const list = h("div", { class: "files-history-list" });
    if (this.operationHistory.length === 0) {
      list.append(h("p", { class: "files-history-empty", text: this.text.operationHistoryEmpty }));
    } else {
      for (const entry of this.operationHistory.slice(0, 100)) {
        list.append(
          h(
            "div",
            { class: `files-history-row ${entry.ok ? "ok" : "failed"}`.trim() },
            h(
              "div",
              { class: "files-history-top" },
              h("b", { text: this.historyKindLabel(entry.kind) }),
              h("span", { class: "files-history-time", text: timestampLabel(entry.at) }),
              h(
                "span",
                {
                  class: `files-history-result ${entry.ok ? "ok" : "failed"}`.trim(),
                  text: entry.ok ? this.text.historyResultOk : this.text.historyResultFailed,
                },
              ),
            ),
            h("div", {
              class: "files-history-paths",
              text: entry.sources.slice(0, 8).join("\n") + (entry.sources.length > 8 ? "\n…" : ""),
            }),
            entry.target !== undefined
              ? h("div", { class: "files-history-target", text: `${this.text.historyTarget}: ${entry.target}` })
              : null,
            entry.detail !== undefined
              ? h("div", { class: "files-history-detail", text: entry.detail })
              : null,
          ),
        );
      }
    }
    const content = h(
      "div",
      { class: "files-history" },
      h("p", { class: "files-history-hint", text: `${this.text.historySources}: ${this.operationHistory.length}` }),
      list,
    );
    this.modal(this.text.operationHistory, content, this.text.clearHistory, () => {
      this.operationHistory = [];
      saveHistory(localStorage, this.operationHistory);
      this.options.notify(this.text.historyCleared);
    });
  }

  private scheduleOperationsClose(): void {
    if (this.operationsCloseTimer !== null) {
      window.clearTimeout(this.operationsCloseTimer);
      this.operationsCloseTimer = null;
    }
    const active = this.operations.some(
      (item) => item.state === "running" || item.state === "queued",
    );
    if (!this.operationsOpen || this.operationsPinned || active || this.operations.length === 0) {
      return;
    }
    this.operationsCloseTimer = window.setTimeout(() => {
      this.operationsCloseTimer = null;
      const stillActive = this.operations.some(
        (item) => item.state === "running" || item.state === "queued",
      );
      if (!this.operationsOpen || this.operationsPinned || stillActive) return;
      this.operationsOpen = false;
      this.renderOperations();
    }, 2600);
  }

  private toggleOperationsPinned(): void {
    this.operationsPinned = !this.operationsPinned;
    try {
      localStorage.setItem(
        "infinityos.domicile.files.operationsPinned",
        this.operationsPinned ? "1" : "0",
      );
    } catch {
      // Storage is optional.
    }
    if (this.operationsPinned) {
      if (this.operationsCloseTimer !== null) {
        window.clearTimeout(this.operationsCloseTimer);
        this.operationsCloseTimer = null;
      }
    } else {
      this.scheduleOperationsClose();
    }
    this.renderOperations();
  }

  private bumpAction(key: string): void {
    this.actionCounts[key] = Math.min(1_000_000, (this.actionCounts[key] ?? 0) + 1);
    try {
      localStorage.setItem(
        "infinityos.domicile.files.actionCounts",
        JSON.stringify(this.actionCounts),
      );
    } catch {
      // Storage is optional.
    }
  }

  private mountFromRecord(record: DiskRecord): MountInfo {
    const device = String(record.device ?? record.name ?? "");
    const mountpoint = String(record.mount ?? "");
    const name = device.startsWith("/dev/") ? device.slice(5) : device;
    const rawLabel = String(record.label ?? "").trim();
    const label = rawLabel !== "" ? rawLabel : device.startsWith("/dev/") ? `Диск ${name}` : device;
    const sizeNumber = typeof record.size === "number" ? record.size : Number(record.size);
    const size =
      Number.isFinite(sizeNumber) && sizeNumber > 0
        ? formatSize(sizeNumber)
        : typeof record.size === "string"
          ? record.size
          : "";
    const system = record.system === true;
    const mounted = record.mounted === true || mountpoint !== "";
    return {
      name,
      device,
      label,
      mountpoint,
      fstype: String(record.fstype ?? ""),
      size,
      removable: record.removable === true || record.hotplug === true || record.rm === true,
      mounted,
      ejectable: record.ejectable === true && !system,
      system,
      percent: typeof record.percent === "number" && Number.isFinite(record.percent) ? record.percent : 0,
    };
  }

  private async mountsFromLsblk(): Promise<MountInfo[]> {
    const output = await this.options.run([
      "lsblk",
      "-P",
      "-o",
      "NAME,LABEL,MOUNTPOINT,FSTYPE,SIZE,RM,HOTPLUG,TRAN,TYPE",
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
      if (!["part", "disk", "crypt", "lvm", "dm"].includes(type)) continue;
      const removable =
        fields.RM === "1" || fields.HOTPLUG === "1" || (fields.TRAN ?? "").toLowerCase() === "usb";
      const mountpoint = fields.MOUNTPOINT ?? "";
      if (mountpoint === "" && !removable) continue;
      const name = fields.NAME ?? "";
      mounts.push({
        name,
        device: `/dev/${name}`,
        label: (fields.LABEL ?? "") !== "" ? (fields.LABEL ?? "") : `Диск ${name}`,
        mountpoint,
        fstype: fields.FSTYPE ?? "",
        size: fields.SIZE ?? "",
        removable,
        mounted: mountpoint !== "",
        ejectable: removable,
        system: mountpoint === "/" || mountpoint === "/boot" || mountpoint === "/boot/efi" || fields.FSTYPE === "squashfs",
        percent: 0,
      });
    }
    return mounts.slice(0, 24);
  }

  private async loadMounts(force = false): Promise<void> {
    if ((this.mountsBusy || this.mountsLoading) && !force) return;
    this.mountsLoading = true;
    try {
      let mounts: MountInfo[] = [];
      let usedApi = false;
      if (this.options.disks) {
        try {
          const records = await this.options.disks.list();
          mounts = records.map((record) => this.mountFromRecord(record));
          usedApi = true;
        } catch {
          usedApi = false;
        }
      }
      if (!usedApi) mounts = await this.mountsFromLsblk();
      const signature = mounts
        .map((mount) =>
          [
            mount.device,
            mount.mountpoint,
            mount.label,
            mount.size,
            mount.fstype,
            mount.mounted ? "1" : "0",
            String(Math.round(mount.percent)),
            mount.ejectable ? "1" : "0",
            mount.removable ? "1" : "0",
          ].join("|"),
        )
        .join("\n");
      if (!force && signature === this.mountsSignature) return;
      this.mountsSignature = signature;
      this.mounts = mounts;
      this.renderMounts();
    } finally {
      this.mountsLoading = false;
    }
  }

  private startMountsWatch(): void {
    // Domicile: do not poll lsblk/udisks every 2 seconds from processes.run —
    // each call allocates an engine process/thread over time.  Refresh on
    // window focus, visibility and the explicit refresh button instead.
    if (!this.mountsListenersBound && typeof window !== "undefined") {
      this.mountsListenersBound = true;
      const refresh = (): void => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        if (this.mountsBusy || this.mountsLoading) return;
        void this.loadMounts();
      };
      this.mountsRefreshHandler = refresh;
      document.addEventListener("visibilitychange", refresh);
      window.addEventListener("focus", refresh);
    }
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
        const detail = [
          mount.size,
          mount.fstype,
          mount.mounted && mount.percent > 0 ? `${Math.round(mount.percent)}%` : "",
        ]
          .filter(Boolean)
          .join(" · ");
        const canControl = !this.mountsBusy && mount.device.startsWith("/dev/") && !mount.system;
        const buttons: HTMLElement[] = [];
        if (mount.mounted) {
          buttons.push(
            h(
              "button",
              {
                class: "files-mount-action",
                attrs: {
                  type: "button",
                  title: this.text.unmount,
                  ...(canControl ? {} : { disabled: "" }),
                },
                on: {
                  click: () => {
                    if (canControl) void this.diskAction(mount, "unmount");
                  },
                },
              },
              icon("eject", 12),
            ),
          );
          if (mount.ejectable) {
            buttons.push(
              h(
                "button",
                {
                  class: "files-mount-action",
                  attrs: {
                    type: "button",
                    title: this.text.eject,
                    ...(canControl ? {} : { disabled: "" }),
                  },
                  on: {
                    click: () => {
                      if (canControl) void this.diskAction(mount, "eject");
                    },
                  },
                },
                icon("power", 12),
              ),
            );
          }
        } else {
          buttons.push(
            h(
              "button",
              {
                class: "files-mount-action",
                attrs: {
                  type: "button",
                  title: this.text.mount,
                  ...(canControl ? {} : { disabled: "" }),
                },
                on: {
                  click: () => {
                    if (canControl) void this.diskAction(mount, "mount");
                  },
                },
              },
              icon("play", 12),
            ),
          );
        }
        return h(
          "div",
          { class: "files-mount" },
          h(
            "button",
            {
              class: "files-place files-place-path",
              attrs: {
                type: "button",
                title: mount.mountpoint || mount.device || `/dev/${mount.name}`,
              },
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
          ...buttons,
        );
      }),
    );
  }

  private async diskAction(
    mount: MountInfo,
    action: "mount" | "unmount" | "eject",
  ): Promise<void> {
    if (this.mountsBusy) return;
    this.mountsBusy = true;
    this.renderMounts();
    try {
      if (this.options.disks) {
        const result =
          action === "mount"
            ? await this.options.disks.mount(mount.device)
            : action === "unmount"
              ? await this.options.disks.unmount(mount.device)
              : await this.options.disks.eject(mount.device);
        if (!result.ok) {
          const title =
            action === "mount"
              ? this.text.mountFailed
              : action === "unmount"
                ? this.text.unmountFailed
                : this.text.ejectFailed;
          this.options.notify(`${title}: ${result.error || this.text.error}`);
          return;
        }
      } else {
        const devicePath = mount.device || `/dev/${mount.name}`;
        if (action === "eject" && mount.mounted) {
          await this.runChecked(["udisksctl", "unmount", "-b", devicePath]);
        }
        const result = await this.runChecked([
          "udisksctl",
          action === "eject" ? "power-off" : action,
          "-b",
          devicePath,
        ]);
        if (!result.ok) {
          const title =
            action === "mount"
              ? this.text.mountFailed
              : action === "unmount"
                ? this.text.unmountFailed
                : this.text.ejectFailed;
          this.options.notify(`${title}: ${result.output || this.text.error}`);
          return;
        }
      }
    } finally {
      this.mountsBusy = false;
      this.mountsSignature = "";
      await this.loadMounts(true);
    }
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

  private async checkNetwork(): Promise<NetworkSupport> {
    if (this.networkSupport !== null) return this.networkSupport;
    if (this.networkCheckPromise !== null) return this.networkCheckPromise;
    this.networkCheckPromise = (async () => {
      try {
        const output = await this.options.run(["sh", "-c", GVFS_PROBE_SCRIPT]);
        this.networkSupport = parseGvfsProbe(output);
      } catch {
        this.networkSupport = { ...EMPTY_NETWORK_SUPPORT };
      }
      return this.networkSupport;
    })().finally(() => {
      this.networkCheckPromise = null;
    });
    return this.networkCheckPromise;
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

  private async showServers(): Promise<void> {
    const host = document.querySelector(".desktop") ?? document.body;
    this.closeMenus();
    const support = await this.checkNetwork();
    const available = supportedProtocols(support);
    let editing = "";
    const list = h("div", { class: "files-servers-list" });
    const message = h("p", { class: "files-server-hint" });
    const supportHint = h("p", {
      class: "files-server-hint",
      text:
        available.length === 0
          ? this.text.networkUnavailable
          : this.text.networkSupportedProtocols.replace("{list}", protocolLabel(support)),
    });
    const nameInput = h("input", {
      class: "custom-app-search files-server-input",
      attrs: { type: "text", placeholder: this.text.serverName, spellcheck: "false" },
    }) as HTMLInputElement;
    const protocolSelect = h("select", { class: "files-server-input" }) as HTMLSelectElement;
    for (const value of NETWORK_PROTOCOLS) {
      const option = h("option", {
        text: value.toUpperCase(),
        attrs: { value },
      }) as HTMLOptionElement;
      option.disabled = support[value] !== true;
      protocolSelect.append(option);
    }
    protocolSelect.value = available[0] ?? "smb";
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
        replace(
          list,
          h("div", {
            class: "files-side-empty",
            text:
              available.length === 0
                ? this.text.networkUnavailable
                : this.text.noServers,
          }),
        );
        return;
      }
      replace(
        list,
        ...this.servers.map((entry) => {
          const uri = `${entry.protocol}://${entry.username ? `${entry.username}@` : ""}${entry.host}${entry.path ? `/${entry.path.replace(/^\/+/, "")}` : ""}`;
          const supported = support[entry.protocol] === true;
          return h(
            "div",
            { class: "files-server-row" },
            h(
              "div",
              { class: "files-server-info" },
              h("b", { text: entry.name || entry.host }),
              h("span", { text: uri, attrs: { title: uri } }),
              supported
                ? null
                : h("span", {
                    class: "files-server-unavailable",
                    text: this.text.networkProtocolUnavailable.replace(
                      "{protocol}",
                      entry.protocol.toUpperCase(),
                    ),
                  }),
            ),
            h(
              "button",
              {
                class: "ghost-button",
                text: this.text.openServer,
                attrs: { type: "button", ...(supported ? {} : { disabled: true }) },
                on: {
                  click: () => {
                    if (!supported) return;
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
      attrs: {
        type: "button",
        ...(available.length === 0 ? { disabled: true } : {}),
      },
      on: {
        click: () => {
          void (async () => {
            const hostValue = hostInput.value.trim();
            if (hostValue === "") {
              message.textContent = this.text.serverFields;
              return;
            }
            const existing = this.servers.find((entry) => entry.id === editing);
            const protocol = protocolSelect.value as NetworkProtocol;
            if (support[protocol] !== true) {
              message.textContent = this.text.networkProtocolUnavailable.replace(
                "{protocol}",
                protocol.toUpperCase(),
              );
              return;
            }
            const entry: ServerEntry = {
              id: existing?.id ?? `srv-${Date.now().toString(36)}`,
              name: nameInput.value.trim() || hostValue,
              protocol,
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
            supportHint,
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
    const support = await this.checkNetwork();
    if (support[entry.protocol] !== true) {
      this.options.notify(
        this.text.networkProtocolUnavailable.replace(
          "{protocol}",
          entry.protocol.toUpperCase(),
        ),
      );
      return;
    }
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
    if (this.primaryPathInput !== undefined) this.primaryPathInput.value = this.current;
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
    this.searchState = "idle";
    this.searchPdfDone = 0;
    this.searchPdfTotal = 0;
    this.search.value = "";
    this.updateSearchProgress();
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
          // Hosts that return size/modified with readDir skip the per-entry
          // stat request (one HTTP round-trip per directory instead of N+1).
          if (typeof entry.size !== "number" || typeof entry.modifiedMs !== "number") {
            try {
              stat = resultOr<StatLike>(await this.options.domicile.files.stat(entryPath), {});
            } catch {
              // The entry may have vanished between readDir and stat.
            }
          }
          return {
            name: entry.name,
            path: entryPath,
            directory: entry.fileType === 1 || stat.fileType === 1,
            size: typeof stat.size === "number"
              ? stat.size
              : typeof entry.size === "number"
                ? entry.size
                : 0,
            modifiedMs: typeof stat.modifiedMs === "number" ? stat.modifiedMs : entry.modifiedMs,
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

  private crumbNodes(): HTMLElement[] {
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
    return nodes;
  }

  private renderCrumbs(): void {
    replace(this.crumbs, ...this.crumbNodes());
    if (this.primaryCrumbs !== undefined) {
      replace(this.primaryCrumbs, ...this.crumbNodes());
    }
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
    const zoom = Math.round(Math.min(1.8, Math.max(0.7, this.iconZoom)) * 100) / 100;
    this.iconZoom = zoom;
    this.root.style.setProperty("--files-icon-size", `${Math.round(34 * zoom)}px`);
    this.root.style.setProperty("--files-card-width", `${Math.round(118 * zoom)}px`);
    this.root.dataset.iconZoom = String(Math.round(zoom * 100));
  }

  private bindIconZoom(element: HTMLElement): void {
    // One delegated listener on the app root covers both panes.  In icon/grid
    // view a plain mouse-wheel scroll zooms the icons (as expected in a file
    // manager), and Ctrl/⌘+wheel zooms too.  Previously only Ctrl+wheel in
    // grid view was handled, so a normal wheel did nothing and WebKit usually
    // consumed Ctrl+wheel for whole-page zoom.
    element.addEventListener(
      "wheel",
      (event) => {
        const target = event.target;
        if (!(target instanceof Element) || target.closest(".files-list") === null) return;
        const grid = this.view === "grid";
        const modifier = event.ctrlKey || event.metaKey;
        if (!grid && !modifier) return;
        event.preventDefault();
        event.stopPropagation();
        const delta =
          event.deltaMode === 1
            ? event.deltaY * 16
            : event.deltaMode === 2
              ? event.deltaY * 400
              : event.deltaY;
        if (delta === 0) return;
        const step = delta < 0 ? 0.1 : -0.1;
        const next = Math.min(1.8, Math.max(0.7, this.iconZoom + step));
        if (Math.abs(next - this.iconZoom) < 0.0001) return;
        this.iconZoom = next;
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
        }, 250);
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
        if (this.operationsOpen && this.operationsCloseTimer !== null) {
          window.clearTimeout(this.operationsCloseTimer);
          this.operationsCloseTimer = null;
        }
        this.renderOperations();
      }),
      this.checkItem(this.text.keepOpen, this.operationsPinned, () => {
        this.toggleOperationsPinned();
      }),
      this.menuItem(this.text.operationHistory, () => this.showHistory()),
      this.menuItem(this.text.undo, () => void this.undo(), false, this.undoStack.length === 0),
      this.menuItem(this.text.redo, () => void this.redo(), false, this.redoStack.length === 0),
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

  private async goDual(path: string, recordHistory = true): Promise<void> {
    const target = path.startsWith("/") ? path : join(this.home, path);
    this.dualPath = target.replace(/\/+$/, "") || "/";
    const token = ++this.dualNavToken;
    const dir = this.dualPath;
    this.dualPathInput.value = this.dualPath;
    if (recordHistory && this.dualHistory[this.dualHistoryIndex] !== this.dualPath) {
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
          // Hosts that return size/modified with readDir skip the per-entry
          // stat request (one HTTP round-trip per directory instead of N+1).
          if (typeof entry.size !== "number" || typeof entry.modifiedMs !== "number") {
            try {
              stat = resultOr<StatLike>(await this.options.domicile.files.stat(entryPath), {});
            } catch {
              // The entry may have vanished between readDir and stat.
            }
          }
          return {
            name: entry.name,
            path: entryPath,
            directory: entry.fileType === 1 || stat.fileType === 1,
            size: typeof stat.size === "number"
              ? stat.size
              : typeof entry.size === "number"
                ? entry.size
                : 0,
            modifiedMs: typeof stat.modifiedMs === "number" ? stat.modifiedMs : entry.modifiedMs,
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

  private dualBack(): void {
    if (this.dualHistoryIndex <= 0) return;
    this.dualHistoryIndex -= 1;
    const target = this.dualHistory[this.dualHistoryIndex];
    if (target !== undefined) void this.goDual(target, false);
  }

  private dualForward(): void {
    if (this.dualHistoryIndex >= this.dualHistory.length - 1) return;
    this.dualHistoryIndex += 1;
    const target = this.dualHistory[this.dualHistoryIndex];
    if (target !== undefined) void this.goDual(target, false);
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
    } else if (control && letter === "z") {
      event.preventDefault();
      if (event.shiftKey) void this.redo();
      else void this.undo();
    } else if (control && letter === "y") {
      event.preventDefault();
      void this.redo();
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
    this.bumpAction("paste");
    const clipboard = this.clipboard;
    this.enqueueTransfer(clipboard.paths, this.dualPath, !clipboard.cut);
    if (clipboard.cut) this.clipboard = null;
  }

  private async openDualEntry(entry: Entry): Promise<void> {
    if (entry.directory) {
      await this.goDual(entry.path);
      return;
    }
    if (isArchiveName(entry.name)) {
      await this.openArchive(entry, this.dualPath);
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
    const quick: QuickMenuItem[] = [
      {
        key: "copy",
        label: this.text.copy,
        iconName: "clipboard",
        action: () => this.dualCopySelection(false),
      },
      {
        key: "paste",
        label: this.text.paste,
        iconName: "paste",
        disabled: this.clipboard === null,
        action: () => this.dualPaste(),
      },
      {
        key: "cut",
        label: this.text.cut,
        iconName: "scissors",
        action: () => this.dualCopySelection(true),
      },
      {
        key: "delete",
        label: this.text.moveToTrash,
        iconName: "trash",
        danger: true,
        action: () => void this.dualRemove(entries, false),
      },
      {
        key: "rename",
        label: entries.length > 1 ? this.text.batchRename : this.text.rename,
        iconName: "pointer",
        action: () => {
          if (entries.length > 1) void this.dualRenameMany(entries);
          else if (single !== undefined) void this.dualRename(single);
        },
      },
      {
        key: "properties",
        label: this.text.properties,
        iconName: "info",
        action: () => this.dualProperties(entries),
      },
    ];
    this.closeMenus();
    const menu = h(
      "div",
      {
        class: "context-menu files-menu",
        attrs: { role: "menu" },
        style: { left: `${event.clientX}px`, top: `${event.clientY}px` },
      },
      this.quickTiles(entries, false, quick),
      h("div", { class: "context-sep" }),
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
      this.sortSubmenu((sort) => this.toggleDualSort(sort), () => this.renderDualList()),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.properties, () => this.dualProperties(entries)),
    );
    this.showMenu(menu);
  }

  private dualEmptyMenu(event: MouseEvent): void {
    this.closeMenus();
    const menu = h(
      "div",
      {
        class: "context-menu files-menu",
        attrs: { role: "menu" },
        style: { left: `${event.clientX}px`, top: `${event.clientY}px` },
      },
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
      this.sortSubmenu((sort) => this.toggleDualSort(sort), () => this.renderDualList()),
    );
    this.showMenu(menu);
  }

  private async dualCreateFolder(): Promise<void> {
    const dir = this.dualPath;
    const name = await this.prompt(this.text.newFolder, this.text.newFolderPrompt);
    if (name === null) return;
    const path = join(dir, name);
    const result = await this.runChecked(["mkdir", "-p", "--", path]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.recordUndo(createFolderAction(path));
    this.changed();
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private async dualCreateFile(): Promise<void> {
    const dir = this.dualPath;
    const name = await this.prompt(this.text.newFile, this.text.newFilePrompt);
    if (name === null) return;
    const path = join(dir, name);
    const result = await this.runChecked(["touch", "--", path]);
    if (!result.ok) {
      this.options.notify(`${this.text.createFileFailed}: ${result.output || this.text.error}`);
      return;
    }
    this.recordUndo(createFileAction(path));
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
    this.recordUndo(renameAction(entry.path, join(parent(entry.path), name)));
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
    const renames: { source: string; target: string }[] = [];
    for (const [index, entry] of entries.entries()) {
      const extension = /\.[^.]+$/.exec(entry.name)?.[0] ?? "";
      const stem = extension === "" ? entry.name : entry.name.slice(0, -extension.length);
      const renamed =
        pattern.replaceAll("{name}", stem).replaceAll("{n}", String(index + 1).padStart(width, "0")) + extension;
      if (renamed === entry.name || renamed.trim() === "") continue;
      const target = join(parent(entry.path), renamed);
      const result = await this.runChecked([
        "mv",
        "--",
        entry.path,
        target,
      ]);
      if (result.ok) renames.push({ source: entry.path, target });
      else failures.push(`${entry.name}: ${result.output || this.text.error}`);
    }
    if (failures.length > 0) this.options.notify(`${this.text.batchRenameFailed}: ${failures.join("; ")}`);
    if (renames.length === 0) return;
    this.recordUndo(renamesAction(renames));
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
    if (permanent) {
      const result = await this.runChecked(["rm", "-rf", "--", ...paths]);
      this.recordHistory("delete", paths, {
        ok: result.ok,
        detail: result.ok ? undefined : result.output,
      });
      if (result.ok) {
        this.clearUndoHistory();
        this.options.notify(this.text.deleteNoUndo);
      }
      if (!result.ok) {
        this.options.notify(
          `${this.text.deleteFailed}: ${result.output || this.text.error}`,
        );
        return;
      }
    } else {
      const result = await this.trashWithFallback(paths);
      this.recordHistory("trash", paths, {
        target: this.trashDir,
        ok: result.ok,
        detail: result.ok ? undefined : result.output,
      });
      if (result.trashed.length > 0) this.recordUndo(trashAction(result.trashed));
      if (!result.ok) {
        this.options.notify(
          `${this.text.trashFailed}: ${result.output || this.text.error}`,
        );
        return;
      }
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
      const permissions = h("div", { class: "files-props-perms" });
      content.append(permissions);
      void this.statInfo(entry.path).then((info) => {
        this.renderStatInfo(permissions, info);
      });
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
      this.searchToken += 1;
      this.searchResults = null;
      this.searchMatched = 0;
      this.searchState = "idle";
      this.searchPdfDone = 0;
      this.searchPdfTotal = 0;
      this.renderList();
      this.updateSearchProgress();
      return;
    }
    if (!this.toolsChecked) await this.checkTools();
    const token = ++this.searchToken;
    const scope = this.searchScope;
    const root = searchScopeRoot(scope, { current: this.current, home: this.home });
    this.searchResults = null;
    this.searchMatched = 0;
    this.searchState = "running";
    this.searchPdfDone = 0;
    this.searchPdfTotal = 0;
    this.renderList();
    this.updateSearchProgress();
    const finish = (entries: Entry[]): void => {
      if (token !== this.searchToken) return;
      this.searchResults = entries;
      this.searchMatched = entries.length;
      this.searchState = "done";
      this.renderList();
      this.updateSearchProgress();
    };
    try {
      if (!this.searchContent) {
        if (!this.searchTools.find) {
          finish([]);
          return;
        }
        const output = await this.runSearchCommand(
          filenameSearchArgs(root, scope, this.showHidden),
        );
        if (output === null || token !== this.searchToken) return;
        const paths = parseNullList(output, 800).filter((path) => path.startsWith("/"));
        finish(
          paths.map((path) => ({
            name: relativeSearchLabel(path, root),
            path,
            directory: false,
            size: 0,
            modifiedMs: undefined,
          })),
        );
        return;
      }
      const candidates = contentSearchCandidates(
        query,
        root,
        scope,
        this.searchTools,
        this.showHidden,
      );
      if (candidates.length === 0) {
        finish([]);
        return;
      }
      const results = new Map<string, Entry>();
      let ran = false;
      for (const candidate of candidates) {
        const output = await this.runSearchCommand(candidate.argv);
        if (token !== this.searchToken) return;
        if (output === null) continue;
        ran = true;
        const hits =
          candidate.tool === "rg"
            ? parseRipgrepJson(output, 500)
            : parseGrepOutput(output, 500);
        for (const hit of hits) {
          if (!hit.path.startsWith("/")) continue;
          results.set(hit.path, {
            name: relativeSearchLabel(hit.path, root),
            path: hit.path,
            directory: false,
            size: 0,
            modifiedMs: undefined,
            snippet: hit.snippet,
            line: hit.line,
            ...(hit.context === undefined ? {} : { context: hit.context }),
          });
        }
        if (hits.length > 0) break;
      }
      if (!ran) {
        finish([]);
        return;
      }
      if (this.searchPdf && this.searchTools.pdftotext) {
        const pdfOutput = await this.options.run(
          pdfSearchArgs(root, scope, this.showHidden),
        );
        if (token !== this.searchToken) return;
        const pdfs = parseNullList(pdfOutput, 200).filter((path) => path.startsWith("/"));
        this.searchPdfTotal = pdfs.length;
        this.updateSearchProgress();
        for (const [index, pdf] of pdfs.entries()) {
          if (token !== this.searchToken) return;
          const text = await this.options.run(pdfTextArgs(pdf));
          if (token !== this.searchToken) return;
          const match = pdfMatch(text, query);
          if (match !== null) {
            results.set(pdf, {
              name: relativeSearchLabel(pdf, root),
              path: pdf,
              directory: false,
              size: 0,
              modifiedMs: undefined,
              snippet: match.snippet,
              line: match.line,
            });
          }
          this.searchPdfDone = index + 1;
          if (index % 4 === 0 || index === pdfs.length - 1) this.updateSearchProgress();
        }
      }
      if (token !== this.searchToken) return;
      finish([...results.values()]);
    } catch {
      if (token === this.searchToken) finish([]);
    }
  }

  /**
   * Run one search command. When the host exposes `processes.spawn`, the
   * child can really be killed by Cancel; the older `run` path keeps the
   * bounded `timeout` and the token simply discards late output.
   */
  private async runSearchCommand(argv: readonly string[]): Promise<string | null> {
    const spawn = this.options.domicile.processes.spawn;
    if (typeof spawn === "function") {
      try {
        const handle = resultOr<SearchProcess | null>(await spawn([...argv]), null);
        if (handle !== null && typeof handle.kill === "function") {
          this.searchProcess = { kill: () => handle.kill?.() };
          try {
            const [stdout, stderr] = await Promise.all([
              readTextStream(handle.stdout),
              readTextStream(handle.stderr),
            ]);
            try {
              await handle.exited;
            } catch {
              // The exit Result is not needed; stdout/stderr carry the hit data.
            }
            return stderr === "" ? stdout : `${stdout}\n${stderr}`;
          } finally {
            this.searchProcess = null;
          }
        }
      } catch {
        this.searchProcess = null;
      }
    }
    return this.options.run([...argv]);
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

  /** Refresh from another shell surface (e.g. after a desktop delete). */
  refresh(): void {
    this.operationHistory = loadHistory(localStorage);
    void this.go(this.current);
    if (this.dual) void this.goDual(this.dualPath);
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
      const searching = this.query !== "" && this.searchState === "running";
      const text = searching
        ? this.text.searchRunning
        : this.query !== ""
          ? this.text.searchNoMatches
          : this.text.empty;
      replace(this.list, h("div", { class: "files-empty", text }));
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
            h("span", { class: "files-name", text: entry.name, attrs: { title: entry.path } }),
            h("span", { class: "files-size", text: entry.directory ? "—" : formatSize(entry.size) }),
            h("span", { class: "files-modified", text: formatDate(entry.modifiedMs) }),
            entry.snippet !== undefined
              ? h("span", {
                  class: "files-search-match",
                  text: `${entry.line !== undefined && entry.line > 0 ? `${entry.line}: ` : ""}${entry.snippet}`,
                })
              : null,
            entry.context !== undefined && entry.context.length > 0
              ? h("span", {
                  class: "files-search-context",
                  text: entry.context.join("\n"),
                })
              : null,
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
    const setStatus = (text: string): void => {
      this.status.textContent = text;
      if (this.primaryStatus !== undefined) this.primaryStatus.textContent = text;
    };
    if (this.query !== "" && this.searchState === "running") {
      setStatus(this.text.searchRunning);
      return;
    }
    if (this.selection.size > 1) {
      const total = this.selectedEntries().reduce((sum, entry) => sum + (entry.directory ? 0 : entry.size), 0);
      setStatus(`${this.text.selected.replace("{count}", String(this.selection.size))} · ${formatSize(total)}`);
      return;
    }
    const selected = this.selected;
    const suffix =
      selected === null
        ? ""
        : ` · ${selected.directory ? this.text.folder : this.text.file}${selected.directory ? "" : ` · ${formatSize(selected.size)}`}`;
    const prefix =
      this.query !== ""
        ? `${this.text.searchResults.replace("{count}", String(shown))} · `
        : this.text.items.replace("{count}", String(shown));
    setStatus(prefix + suffix);
  }

  private async previewTempDir(): Promise<string> {
    this.previewTempSeq += 1;
    const dir = `/tmp/infinity-files-preview-${Date.now().toString(36)}-${this.previewTempSeq}`;
    await this.runChecked(["mkdir", "-p", "--", dir]);
    return dir;
  }

  private async removePreviewTemp(dir: string): Promise<void> {
    if (dir === "") return;
    await this.runChecked(["rm", "-rf", "--", dir]);
  }

  /** Capture binary stdout, used by `dcraw -e -c` embedded thumbnails. */
  private async runPreviewBytes(argv: readonly string[]): Promise<Uint8Array> {
    const spawn = this.options.domicile.processes.spawn;
    if (typeof spawn !== "function") return new Uint8Array();
    try {
      const handle = resultOr<SearchProcess | null>(await spawn([...argv]), null);
      if (handle === null) return new Uint8Array();
      const bytes = await readBytesStream(handle.stdout);
      try {
        await handle.exited;
      } catch {
        // A non-zero exit still may have written a usable thumbnail.
      }
      return bytes;
    } catch {
      return new Uint8Array();
    }
  }

  private showPreviewImage(
    bytes: Uint8Array,
    mime: string,
    entry: Entry,
    title: HTMLElement,
    name: HTMLElement,
    meta: HTMLElement,
    extra: HTMLElement | null = null,
  ): void {
    const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
    this.previewUrl = URL.createObjectURL(blob);
    replace(
      this.preview,
      title,
      name,
      h("img", {
        class: "files-preview-image",
        attrs: { src: this.previewUrl, alt: entry.name },
      }),
      extra,
      meta,
    );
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
    let fallbackHint = "";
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
    if (isVideoName(entry.name)) {
      if (entry.size <= VIDEO_STREAM_LIMIT) {
        try {
          const result = await this.options.domicile.files.read(entry.path);
          if (token !== this.previewToken || this.selected?.path !== entry.path) return;
          const bytes = resultOr<Uint8Array>(result, new Uint8Array());
          if (bytes.length > 0) {
            const blob = new Blob([bytes as unknown as BlobPart], {
              type: videoMime(entry.name),
            });
            this.previewUrl = URL.createObjectURL(blob);
            const video = h("video", {
              class: "files-preview-video",
              attrs: {
                src: this.previewUrl,
                controls: true,
                preload: "metadata",
              },
            });
            video.addEventListener("error", () => {
              if (this.selected?.path !== entry.path) return;
              replace(
                this.preview,
                title,
                name,
                h("div", { class: "files-preview-icon" }, icon("file", 42)),
                meta,
                h("div", { class: "files-preview-hint", text: this.text.previewVideoHint }),
              );
            });
            replace(
              this.preview,
              title,
              name,
              video,
              meta,
              h("div", { class: "files-preview-meta", text: this.text.previewVideoHint }),
            );
            return;
          }
        } catch {
          if (token !== this.previewToken || this.selected?.path !== entry.path) return;
          // Fall through to the ffmpeg thumbnail or the icon.
        }
      }
      if (!this.toolsChecked) await this.checkTools();
      if (this.previewTools.ffmpeg) {
        const dir = await this.previewTempDir();
        try {
          const target = join(dir, "thumbnail.jpg");
          const converted = await this.runChecked(
            ffmpegThumbnailArgv(entry.path, target),
            dir,
          );
          if (converted.ok) {
            const result = await this.options.domicile.files.read(target);
            if (token !== this.previewToken || this.selected?.path !== entry.path) return;
            const bytes = resultOr<Uint8Array>(result, new Uint8Array());
            if (bytes.length > 0) {
              this.showPreviewImage(
                bytes,
                "image/jpeg",
                entry,
                title,
                name,
                meta,
                h("div", { class: "files-preview-meta", text: this.text.previewVideoHint }),
              );
              return;
            }
          }
        } finally {
          await this.removePreviewTemp(dir);
        }
      }
      fallbackHint = this.text.previewVideoHint;
    }
    if (isOfficeName(entry.name)) {
      if (!this.toolsChecked) await this.checkTools();
      const command = officeCommand(this.previewTools);
      if (command !== null) {
        const dir = await this.previewTempDir();
        try {
          const profile = join(dir, "profile");
          await this.runChecked(["mkdir", "-p", "--", profile]);
          const converted = await this.runChecked(
            officeConvertArgv(command, entry.path, dir, profile),
            dir,
          );
          if (converted.ok) {
            const pdf = officePreviewPath(entry.path, dir);
            const result = await this.options.domicile.files.read(pdf);
            if (token !== this.previewToken || this.selected?.path !== entry.path) return;
            const bytes = resultOr<Uint8Array>(result, new Uint8Array());
            if (bytes.length > 0) {
              const blob = new Blob([bytes as unknown as BlobPart], {
                type: "application/pdf",
              });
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
          }
        } finally {
          await this.removePreviewTemp(dir);
        }
      }
      fallbackHint = this.text.previewOfficeMissing;
    }
    if (isRawName(entry.name)) {
      if (!this.toolsChecked) await this.checkTools();
      const dir = await this.previewTempDir();
      try {
        const target = join(dir, "raw-preview.jpg");
        for (const candidate of rawPreviewCandidates(entry.path, target, this.previewTools)) {
          let bytes: Uint8Array<ArrayBufferLike> = new Uint8Array();
          if (candidate.output === undefined) {
            bytes = await this.runPreviewBytes(candidate.argv);
          } else {
            const converted = await this.runChecked(candidate.argv, dir);
            if (converted.ok) {
              const result = await this.options.domicile.files.read(candidate.output);
              bytes = resultOr<Uint8Array>(result, new Uint8Array());
            }
          }
          if (token !== this.previewToken || this.selected?.path !== entry.path) return;
          if (bytes.length > 0) {
            this.showPreviewImage(bytes, candidate.mime, entry, title, name, meta);
            return;
          }
        }
      } finally {
        await this.removePreviewTemp(dir);
      }
      fallbackHint = this.text.previewRawMissing;
    }
    if (token !== this.previewToken || this.selected?.path !== entry.path) return;
    replace(
      this.preview,
      title,
      name,
      h("div", { class: "files-preview-icon" }, icon("file", 42)),
      meta,
      fallbackHint === ""
        ? null
        : h("div", { class: "files-preview-hint", text: fallbackHint }),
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
    if (isArchiveName(entry.name)) {
      await this.openArchive(entry, this.current);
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

  /**
   * List an archive through the 7z/unzip/bsdtar/tar commands (fallback used
   * when the backend archive API is unavailable, e.g. in preview hosts).
   */
  private async commandArchiveListing(
    archivePath: string,
    tools: ArchiveTools,
    password?: string,
  ): Promise<{
    ok: boolean;
    items: ArchiveViewItem[];
    truncated: boolean;
    format: string;
    encrypted: boolean;
    supportsMembers: boolean;
    error?: string;
  }> {
    let lastOutput = "";
    let currentPassword = password;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const candidates = archiveListCandidates(archivePath, tools, currentPassword);
      for (const candidate of candidates) {
        const result = await this.runChecked(candidate.argv);
        if (result.ok && result.output.trim() !== "") {
          const rawPaths = archiveListPaths(candidate.tool, result.output, archivePath);
          const items: ArchiveViewItem[] = [];
          const seen = new Set<string>();
          const limit = 5000;
          let truncated = false;
          for (const raw of rawPaths) {
            if (items.length >= limit) {
              truncated = true;
              break;
            }
            const norm = normalizeArchivePath(raw);
            if (norm === "" || seen.has(norm)) continue;
            seen.add(norm);
            items.push({
              name: raw,
              norm,
              size: 0,
              dir: raw.endsWith("/"),
              unsafe: archivePathIsUnsafe(raw),
              link: false,
            });
          }
          return {
            ok: true,
            items,
            truncated,
            format: candidate.tool,
            encrypted: false,
            supportsMembers: false,
          };
        }
        lastOutput = result.output || lastOutput;
      }
      if (attempt === 0 && currentPassword === undefined && archiveLooksEncrypted(lastOutput)) {
        const entered = await this.prompt(
          this.text.archivePassword,
          this.text.archivePasswordRequired,
          "",
          this.text.openArchive,
          true,
        );
        if (entered === null || entered === "") break;
        currentPassword = entered;
        continue;
      }
      break;
    }
    return {
      ok: false,
      items: [],
      truncated: false,
      format: "",
      encrypted: archiveLooksEncrypted(lastOutput),
      supportsMembers: false,
      error: lastOutput.split(/\r?\n/).filter(Boolean).slice(-2).join(" "),
    };
  }

  private async openArchive(entry: Entry, dir = this.current): Promise<void> {
    let backendError = "";
    let listing:
      | {
          ok: boolean;
          items: ArchiveViewItem[];
          truncated: boolean;
          format: string;
          encrypted: boolean;
          supportsMembers: boolean;
          error?: string;
        }
      | null = null;
    if (this.options.archive !== undefined) {
      const response = await this.options.archive.list(entry.path, 5000);
      if (response.ok === true && Array.isArray(response.items)) {
        const items: ArchiveViewItem[] = [];
        for (const raw of response.items as ArchiveApiEntry[]) {
          if (raw === null || typeof raw !== "object") continue;
          const name = typeof raw.name === "string" ? raw.name : "";
          if (name === "") continue;
          const norm = normalizeArchivePath(
            typeof raw.norm === "string" && raw.norm !== "" ? raw.norm : name,
          );
          if (norm === "") continue;
          const size = Number(raw.size);
          const mtime = Number(raw.mtime);
          items.push({
            name,
            norm,
            size: Number.isFinite(size) && size > 0 ? size : 0,
            dir: raw.dir === true || name.endsWith("/"),
            unsafe: raw.unsafe === true || archivePathIsUnsafe(name),
            link: raw.link === true,
            mtime: Number.isFinite(mtime) && mtime > 0 ? mtime : undefined,
          });
        }
        const capabilities = Array.isArray(response.capabilities)
          ? response.capabilities.filter((value): value is string => typeof value === "string")
          : [];
        listing = {
          ok: true,
          items,
          truncated: response.truncated === true,
          format: typeof response.format === "string" ? response.format : "",
          encrypted: response.encrypted === true,
          supportsMembers: capabilities.includes("members"),
        };
      } else if (typeof response.error === "string") {
        backendError = response.error;
      }
    }
    if (listing === null) {
      const tools = await this.ensureArchiveTools();
      listing = await this.commandArchiveListing(entry.path, tools);
      if (!listing.ok) {
        const detail = listing.error || backendError;
        this.options.notify(
          `${this.text.archiveOpenFailed}${detail !== "" ? `: ${detail}` : ""}`,
        );
        return;
      }
    }
    this.archiveView = {
      archivePath: entry.path,
      name: entry.name,
      dir,
      format: listing.format,
      items: listing.items,
      truncated: listing.truncated,
      encrypted: listing.encrypted,
      supportsMembers: listing.supportsMembers,
      cwd: "",
      selected: new Set<string>(),
      loading: false,
      error: "",
      limit: 5000,
      busy: false,
    };
    this.renderArchiveView(true);
  }

  private closeArchiveView(): void {
    if (this.archiveViewEl !== null) {
      this.archiveViewEl.remove();
      this.archiveViewEl = null;
    }
    this.archiveView = null;
  }

  private cleanupArchiveTempDirs(): void {
    if (this.archiveTempDirs.length === 0) return;
    const dirs = this.archiveTempDirs.splice(0);
    if (dirs.length === 0) return;
    try {
      const result = this.options.domicile.processes.run(["rm", "-rf", "--", ...dirs]);
      void Promise.resolve(result).catch(() => undefined);
    } catch {
      // The page may be closing; temp directories live under /tmp anyway.
    }
  }

  /** Files (not folders) currently selected in the archive view. */
  private archiveSelectedFiles(): ArchiveViewItem[] {
    const state = this.archiveView;
    if (state === null || state.selected.size === 0) return [];
    const result: ArchiveViewItem[] = [];
    const seen = new Set<string>();
    for (const item of state.items) {
      if (!state.selected.has(item.norm) || item.dir) continue;
      if (seen.has(item.norm)) continue;
      seen.add(item.norm);
      result.push(item);
    }
    return result;
  }

  private archiveSelectedSingleFile(): ArchiveViewItem | null {
    const state = this.archiveView;
    if (state === null || state.selected.size !== 1) return null;
    const files = this.archiveSelectedFiles();
    return files.length === 1 ? files[0] ?? null : null;
  }

  private archiveEntriesForCwd(): ArchiveBrowseEntry[] {
    const state = this.archiveView;
    if (state === null) return [];
    const prefix = state.cwd === "" ? "" : `${state.cwd}/`;
    const found = new Map<string, ArchiveViewItem>();
    for (const item of state.items) {
      let norm = item.norm;
      if (prefix !== "") {
        if (!norm.startsWith(prefix)) continue;
        norm = norm.slice(prefix.length);
      }
      if (norm === "") continue;
      const slash = norm.indexOf("/");
      if (slash >= 0) {
        const segment = norm.slice(0, slash);
        if (segment === "" || segment === "." || segment === "..") continue;
        const folderNorm = `${prefix}${segment}`;
        if (!found.has(folderNorm)) {
          found.set(folderNorm, {
            name: segment,
            norm: folderNorm,
            size: 0,
            dir: true,
            unsafe: false,
            link: false,
          });
        }
      } else if (!found.has(`${prefix}${norm}`)) {
        found.set(`${prefix}${norm}`, item);
      }
    }
    return [...found.values()]
      .sort((first, second) => {
        if (first.dir !== second.dir) return first.dir ? -1 : 1;
        return first.name.localeCompare(second.name);
      })
      .map((item) => ({ item, parent: false }));
  }

  private setArchiveCwd(cwd: string): void {
    const state = this.archiveView;
    if (state === null) return;
    state.cwd = cwd;
    state.selected.clear();
    this.renderArchiveView();
  }

  private updateArchiveControls(): void {
    const state = this.archiveView;
    const overlay = this.archiveViewEl;
    if (state === null || overlay === null) return;
    const selected = new Set(state.selected);
    overlay.querySelectorAll<HTMLElement>(".files-archive-row[data-archive-path]").forEach((row) => {
      const selectedNow = selected.has(row.dataset.archivePath ?? "");
      row.classList.toggle("selected", selectedNow);
      row.setAttribute("aria-selected", selectedNow ? "true" : "false");
    });
    const single = this.archiveSelectedSingleFile();
    const selectedCount = this.archiveSelectedFiles().length;
    const openButton = overlay.querySelector<HTMLButtonElement>('[data-archive-action="open"]');
    const extractSelected = overlay.querySelector<HTMLButtonElement>('[data-archive-action="extract-selected"]');
    const extractAll = overlay.querySelector<HTMLButtonElement>('[data-archive-action="extract-all"]');
    if (openButton !== null) {
      openButton.disabled = state.busy || single === null;
    }
    if (extractSelected !== null) {
      extractSelected.disabled = state.busy || selectedCount === 0;
    }
    if (extractAll !== null) {
      extractAll.disabled = state.busy;
    }
    const status = overlay.querySelector<HTMLElement>(".files-archive-status-text");
    if (status !== null) {
      const total = state.items.length;
      const parts = [this.text.items.replace("{count}", String(total))];
      if (selectedCount > 0) {
        parts.push(this.text.archiveSelectedCount.replace("{count}", String(selectedCount)));
      }
      status.textContent = parts.join(" · ");
    }
    overlay.dataset.archiveSelected = String(selectedCount);
  }

  private renderArchiveView(focus = false): void {
    const state = this.archiveView;
    if (state === null) {
      this.closeArchiveView();
      return;
    }
    const previous = this.archiveViewEl;
    const scrollTop =
      previous?.querySelector<HTMLElement>(".files-archive-entries")?.scrollTop ?? 0;
    const rowsHost = h("div", {
      class: "files-archive-entries",
      attrs: { role: "listbox", "aria-label": this.text.archiveContents, tabindex: "0" },
    });
    const entries = state.loading ? [] : this.archiveEntriesForCwd();
    if (state.cwd !== "") {
      const parentRow = h(
        "button",
        {
          class: "files-archive-row files-archive-parent",
          attrs: { type: "button", "data-archive-parent": "1" },
          on: {
            click: () => this.setArchiveCwd(archiveParentDir(state.cwd)),
          },
        },
        icon("arrowUp", 15),
        h("span", { class: "files-archive-row-name", text: ".." }),
        h("span", { class: "files-archive-row-size", text: "" }),
      );
      rowsHost.append(parentRow);
    }
    if (!state.loading && entries.length === 0) {
      rowsHost.append(
        h("div", {
          class: "files-empty files-archive-empty",
          text: state.items.length === 0 ? this.text.archiveEmpty : this.text.archiveFolderEmpty,
        }),
      );
    }
    for (const entry of entries) {
      const item = entry.item;
      const selected = state.selected.has(item.norm);
      const badges: string[] = [];
      if (item.unsafe) badges.push(this.text.archiveEntryUnsafe);
      if (item.link) badges.push(this.text.archiveEntryLink);
      const row = h(
        "div",
        {
          class: `files-archive-row ${selected ? "selected" : ""}`.trim(),
          attrs: {
            role: "option",
            "aria-selected": selected ? "true" : "false",
            tabindex: "-1",
            "data-archive-path": item.norm,
            "data-archive-dir": item.dir ? "1" : "0",
            title: item.norm,
          },
        },
        icon(item.dir ? "folder" : "file", 16),
        h("span", { class: "files-archive-row-name", text: item.name }),
        badges.length > 0
          ? h("span", { class: "files-archive-badge", text: badges.join(" · ") })
          : null,
        h("span", {
          class: "files-archive-row-size",
          text: item.dir ? "—" : formatSize(item.size),
        }),
      );
      row.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.ctrlKey || event.metaKey) {
          if (state.selected.has(item.norm)) state.selected.delete(item.norm);
          else state.selected.add(item.norm);
        } else {
          state.selected.clear();
          state.selected.add(item.norm);
        }
        this.updateArchiveControls();
      });
      row.addEventListener("dblclick", (event) => {
        event.stopPropagation();
        if (item.dir) {
          this.setArchiveCwd(item.norm);
          return;
        }
        state.selected.clear();
        state.selected.add(item.norm);
        this.updateArchiveControls();
        void this.openArchiveEntry(item);
      });
      rowsHost.append(row);
    }

    const crumbs = h("nav", {
      class: "files-archive-crumbs",
      attrs: { "aria-label": this.text.path },
    });
    const addCrumb = (label: string, target: string, current: boolean): void => {
      if (crumbs.childElementCount > 0) {
        crumbs.append(h("span", { class: "files-crumb-sep", text: "›" }));
      }
      crumbs.append(
        h("button", {
          class: `files-crumb ${current ? "active" : ""}`.trim(),
          text: label,
          attrs: { type: "button", "data-archive-cwd": target },
          on: { click: () => this.setArchiveCwd(target) },
        }),
      );
    };
    addCrumb(this.text.archiveRoot, "", state.cwd === "");
    let built = "";
    for (const part of state.cwd.split("/").filter(Boolean)) {
      built = built === "" ? part : `${built}/${part}`;
      addCrumb(part, built, built === state.cwd);
    }

    const notices: HTMLElement[] = [];
    if (state.truncated) {
      notices.push(
        h("div", {
          class: "files-archive-notice",
          text: this.text.archiveTruncated.replace("{count}", String(state.items.length)),
        }),
      );
    }
    if (state.encrypted) {
      notices.push(
        h("div", { class: "files-archive-notice", text: this.text.archiveEncryptedNotice }),
      );
    }
    if (state.error !== "") {
      notices.push(
        h("div", { class: "files-archive-notice danger", text: state.error }),
      );
    }

    const actionButton = (
      action: string,
      label: string,
      iconName: string,
      primary = false,
    ): HTMLElement =>
      h(
        "button",
        {
          class: `files-archive-action ${primary ? "primary-button" : "secondary-button"}`.trim(),
          attrs: { type: "button", "data-archive-action": action },
          on: {
            click: (event) => {
              event.stopPropagation();
              if (action === "close") this.closeArchiveView();
              else if (action === "open") {
                const single = this.archiveSelectedSingleFile();
                if (single !== null) void this.openArchiveEntry(single);
              } else if (action === "extract-all") void this.extractArchiveAll();
              else if (action === "extract-selected") void this.extractArchiveSelected();
            },
          },
        },
        icon(iconName, 14),
        h("span", { text: label }),
      );

    const overlay = h(
      "div",
      {
        class: "files-archive-view",
        attrs: {
          role: "dialog",
          "aria-modal": "true",
          "aria-label": this.text.archiveViewTitle.replace("{name}", state.name),
          tabindex: "-1",
          "data-archive-path": state.archivePath,
          "data-archive-cwd": state.cwd,
          "data-archive-selected": String(this.archiveSelectedFiles().length),
        },
      },
      h(
        "header",
        { class: "files-archive-head" },
        h(
          "div",
          { class: "files-archive-title-wrap" },
          h("span", { class: "files-archive-title-icon" }, icon("archive", 20)),
          h(
            "div",
            { class: "files-archive-title-copy" },
            h("b", {
              class: "files-archive-title",
              text: state.name,
              attrs: { title: state.archivePath },
            }),
            h("span", {
              class: "files-archive-subtitle",
              text: [state.format.toUpperCase(), state.dir].filter(Boolean).join(" · "),
            }),
          ),
        ),
        h(
          "div",
          { class: "files-archive-actions" },
          actionButton("open", this.text.archiveEntryOpen, "file", false),
          actionButton("extract-selected", this.text.archiveExtractSelected, "download", false),
          actionButton("extract-all", this.text.archiveExtractAll, "layers", true),
          actionButton("close", this.text.archiveClose, "close", false),
        ),
      ),
      crumbs,
      notices.length > 0 ? h("div", { class: "files-archive-notices" }, ...notices) : null,
      rowsHost,
      h(
        "footer",
        { class: "files-archive-status" },
        h("span", { class: "files-archive-status-text", text: "" }),
        h("span", { class: "files-archive-status-hint", text: this.text.archiveViewHint }),
      ),
    );
    overlay.addEventListener("click", (event) => {
      if (event.target === rowsHost) {
        state.selected.clear();
        this.updateArchiveControls();
      }
    });
    overlay.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.closeArchiveView();
      } else if (event.key === "Backspace" && state.cwd !== "") {
        event.preventDefault();
        this.setArchiveCwd(archiveParentDir(state.cwd));
      } else if (event.key === "Enter") {
        const single = this.archiveSelectedSingleFile();
        if (single !== null && !state.busy) {
          event.preventDefault();
          void this.openArchiveEntry(single);
        }
      }
    });
    if (previous !== null) previous.replaceWith(overlay);
    else this.root.append(overlay);
    this.archiveViewEl = overlay;
    rowsHost.scrollTop = scrollTop;
    this.updateArchiveControls();
    if (focus) {
      queueMicrotask(() => {
        rowsHost.focus({ preventScroll: true });
      });
    }
  }

  private async extractMembersWithCommands(
    state: ArchiveViewState,
    items: readonly ArchiveViewItem[],
    dest: string,
    password?: string,
  ): Promise<{ ok: boolean; error?: string; cancelled?: boolean }> {
    if (items.length === 0) return { ok: false, error: this.text.archiveExtractNothing };
    const unsafe = items.filter((item) => item.unsafe || item.link);
    if (unsafe.length > 0) return { ok: false, error: this.text.archiveUnsafe };
    const tools = await this.ensureArchiveTools();
    const members = items.map((item) => item.name);
    const timeoutArgv = (argv: string[]): string[] => ["timeout", "180", ...argv];
    const buildCandidates = (pwd?: string): ArchiveCommand[] => {
      const candidates: ArchiveCommand[] = [];
      const secret = pwd !== undefined && pwd !== "";
      if (tools["7z"] === true) {
        candidates.push({
          tool: "7z",
          argv: timeoutArgv([
            "7z",
            "x",
            "-y",
            ...(secret ? [`-p${pwd}`] : []),
            `-o${dest}`,
            "--",
            state.archivePath,
            ...members,
          ]),
        });
      }
      if (tools.bsdtar === true) {
        candidates.push({
          tool: "bsdtar",
          argv: timeoutArgv([
            "bsdtar",
            "-xf",
            state.archivePath,
            "-C",
            dest,
            "--",
            ...members,
          ]),
        });
      }
      if (tools.unzip === true) {
        candidates.push({
          tool: "unzip",
          argv: timeoutArgv([
            "unzip",
            "-o",
            ...(secret ? ["-P", pwd as string] : []),
            state.archivePath,
            ...members,
            "-d",
            dest,
          ]),
        });
      }
      if (tools.tar === true) {
        candidates.push({
          tool: "tar",
          argv: timeoutArgv(["tar", "-xf", state.archivePath, "-C", dest, "--", ...members]),
        });
      }
      if (tools["unrar"] === true) {
        candidates.push({
          tool: "unrar",
          argv: timeoutArgv([
            "unrar",
            "x",
            "-o+",
            ...(secret ? [`-p${pwd}`] : []),
            state.archivePath,
            ...members,
            `${dest.replace(/\/+$/, "")}/`,
          ]),
        });
      }
      return candidates;
    };
    if (buildCandidates(password).length === 0) {
      return {
        ok: false,
        error: this.text.searchToolUnavailable.replace("{tool}", "7z / bsdtar / unzip / tar"),
      };
    }
    let currentPassword = password;
    let lastOutput = "";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      for (const candidate of buildCandidates(currentPassword)) {
        const result = await this.runChecked(candidate.argv);
        if (result.ok) return { ok: true };
        lastOutput = result.output || lastOutput;
      }
      if (attempt === 0 && currentPassword === undefined && archiveLooksEncrypted(lastOutput)) {
        const entered = await this.prompt(
          this.text.archivePassword,
          this.text.archivePasswordRequired,
          "",
          this.text.extractHere,
          true,
        );
        if (entered === null || entered === "") {
          return { ok: false, error: this.text.archiveCancelled, cancelled: true };
        }
        currentPassword = entered;
        continue;
      }
      break;
    }
    return {
      ok: false,
      error: lastOutput.split(/\r?\n/).filter(Boolean).slice(-2).join(" "),
    };
  }

  private async extractMembersTo(
    state: ArchiveViewState,
    items: readonly ArchiveViewItem[],
    dest: string,
    password?: string,
  ): Promise<{ ok: boolean; error?: string; cancelled?: boolean; ignoredMembers?: boolean }> {
    if (items.length === 0) return { ok: false, error: this.text.archiveExtractNothing };
    let currentPassword = password;
    if (this.options.archive !== undefined && state.supportsMembers) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const response = await this.options.archive.extract(state.archivePath, dest, {
          members: items.map((item) => item.name),
          ...(currentPassword !== undefined && currentPassword !== "" ? { password: currentPassword } : {}),
        });
        if (response.ok === true) {
          const returned = Array.isArray(response.members) ? response.members : null;
          if (returned === null) {
            // Old server.py ignored the members parameter and extracted the
            // whole archive; the files are present, but "extract selected"
            // must clean up and redo only the selection.
            return { ok: true, ignoredMembers: true };
          }
          const returnedNorms = new Set(
            returned.filter((value): value is string => typeof value === "string").map(normalizeArchivePath),
          );
          if (items.every((item) => returnedNorms.has(item.norm))) {
            return { ok: true };
          }
          return { ok: true, ignoredMembers: true };
        }
        if (response.encrypted === true && currentPassword === undefined && attempt === 0) {
          const entered = await this.prompt(
            this.text.archivePassword,
            this.text.archivePasswordRequired,
            "",
            this.text.extractHere,
            true,
          );
          if (entered === null || entered === "") {
            return { ok: false, error: this.text.archiveCancelled, cancelled: true };
          }
          currentPassword = entered;
          continue;
        }
        if (response.encrypted === true) {
          return { ok: false, error: typeof response.error === "string" ? response.error : this.text.extractFailed };
        }
        break;
      }
    }
    return this.extractMembersWithCommands(state, items, dest, currentPassword);
  }

  private async openArchiveEntry(item: ArchiveViewItem): Promise<void> {
    const state = this.archiveView;
    if (state === null || state.busy) return;
    if (item.dir) {
      this.setArchiveCwd(item.norm);
      return;
    }
    if (item.unsafe || item.link) {
      this.options.notify(`${this.text.archiveOpenEntryFailed}: ${this.text.archiveUnsafe}`);
      return;
    }
    state.busy = true;
    this.updateArchiveControls();
    try {
      const temp = await this.runChecked(["mktemp", "-d", "/tmp/infinityos-files-archive-XXXXXX"]);
      const tempDir = temp.output.trim().split(/\r?\n/).filter(Boolean).pop()?.trim() ?? "";
      if (!temp.ok || tempDir === "") {
        this.options.notify(this.text.archiveTempFailed);
        return;
      }
      this.archiveTempDirs.push(tempDir);
      this.archiveTempSeq += 1;
      const extracted = await this.extractMembersTo(state, [item], tempDir);
      if (!extracted.ok) {
        if (extracted.cancelled !== true) {
          this.options.notify(
            `${this.text.archiveOpenEntryFailed}${extracted.error ? `: ${extracted.error}` : ""}`,
          );
        }
        return;
      }
      const target = join(tempDir, item.norm);
      if (!(await this.pathExists(target))) {
        this.options.notify(this.text.archiveOpenEntryFailed);
        return;
      }
      const entry: Entry = {
        name: baseName(target),
        path: target,
        directory: false,
        size: item.size,
        modifiedMs: undefined,
      };
      if (isArchiveName(entry.name)) {
        await this.openArchive(entry, parent(target) || tempDir);
        return;
      }
      if (WINDOWS_FILE.test(entry.name) && this.options.openWindows !== undefined) {
        this.options.openWindows(entry.path);
        return;
      }
      const ext = extensionOf(entry.name);
      const defaultKey = ext === "" ? "" : this.defaultApps[ext] ?? "";
      if (defaultKey !== "") {
        const app = (this.options.apps?.() ?? []).find((candidate) => candidate.key === defaultKey);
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
    } finally {
      state.busy = false;
      if (this.archiveView === state) this.updateArchiveControls();
    }
  }

  private async extractArchiveAll(): Promise<void> {
    const state = this.archiveView;
    if (state === null || state.busy) return;
    const entry: Entry = {
      name: state.name,
      path: state.archivePath,
      directory: false,
      size: 0,
      modifiedMs: undefined,
    };
    await this.extract(entry, state.dir);
  }

  private async extractArchiveSelected(): Promise<void> {
    const state = this.archiveView;
    if (state === null || state.busy) return;
    const items = this.archiveSelectedFiles();
    if (items.length === 0) {
      this.options.notify(this.text.archiveExtractNothing);
      return;
    }
    const dir = state.dir;
    const target = await this.uniqueTransferTarget(dir, archiveStem(state.name), true);
    const prepared = await this.runChecked(["mkdir", "-p", "--", target]);
    if (!prepared.ok) {
      this.options.notify(`${this.text.extractFailed}: ${prepared.output || this.text.error}`);
      return;
    }
    state.busy = true;
    this.updateArchiveControls();
    const progress = this.showArchiveProgress(this.text.archiveExtracting);
    progress.update(this.text.archiveExtracting);
    let result: { ok: boolean; error?: string; cancelled?: boolean; ignoredMembers?: boolean };
    try {
      result = await this.extractMembersTo(state, items, target);
      if (result.ok && result.ignoredMembers === true) {
        // server.py did not pass `members` through: clean and redo the
        // selection with the command fallback.
        await this.runChecked(["rm", "-rf", "--", target]);
        await this.runChecked(["mkdir", "-p", "--", target]);
        result = await this.extractMembersWithCommands(state, items, target);
      }
    } finally {
      progress.close();
      state.busy = false;
      if (this.archiveView === state) this.updateArchiveControls();
    }
    if (!result.ok) {
      await this.runChecked(["rm", "-rf", "--", target]);
      if (result.cancelled !== true) {
        this.options.notify(
          `${this.text.extractFailed}${result.error ? `: ${result.error}` : ""}`,
        );
      }
      return;
    }
    this.changed();
    this.recordHistory("extract", [state.archivePath], { target });
    this.options.notify(
      this.text.archiveExtractSelectedDone
        .replace("{count}", String(items.length))
        .replace("{target}", target),
    );
    if (this.current === dir) await this.go(dir);
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
  }

  private showArchiveProgress(title: string): {
    update: (text: string, ratio?: number) => void;
    close: () => void;
  } {
    const host = document.querySelector(".desktop") ?? document.body;
    const status = h("div", {
      class: "files-archive-progress-text",
      text: this.text.previewLoading,
    });
    const fill = h("div", { class: "files-archive-progress-fill" });
    const bar = h(
      "div",
      { class: "files-archive-progress-bar indeterminate" },
      fill,
    );
    const cancel = h("button", {
      class: "secondary-button",
      text: this.text.archiveCancel,
      attrs: { type: "button" },
      on: {
        click: () => {
          this.archiveCancel = true;
          status.textContent = this.text.archiveCancelled;
          cancel.disabled = true;
          this.archiveJob?.kill();
        },
      },
    }) as HTMLButtonElement;
    const backdrop = h(
      "div",
      { class: "modal-backdrop files-modal files-archive-progress" },
      h(
        "div",
        { class: "modal-card files-archive-progress-card" },
        h("div", { class: "modal-copy" }, h("h2", { text: title })),
        status,
        bar,
        h("div", { class: "modal-actions" }, cancel),
      ),
    );
    host.append(backdrop);
    return {
      update: (text, ratio) => {
        status.textContent = text;
        if (ratio === undefined) {
          bar.classList.add("indeterminate");
          fill.style.width = "35%";
        } else {
          bar.classList.remove("indeterminate");
          fill.style.width = `${Math.max(2, Math.min(100, Math.round(ratio * 100)))}%`;
        }
      },
      close: () => backdrop.remove(),
    };
  }

  private async pathSize(path: string): Promise<number> {
    const output = await this.options.run([
      "sh",
      "-c",
      `du -sb -- ${shq(path)} 2>/dev/null | cut -f1`,
    ]);
    const size = Number(output.trim());
    return Number.isFinite(size) && size >= 0 ? size : 0;
  }

  /**
   * Run one archive command with a progress dialog. When `spawn` exists the
   * Cancel button kills the process group; otherwise the bounded `timeout` in
   * the argv still stops it and the flag prevents a partial result from being
   * treated as success.
   */
  private async runArchiveCommand(
    argv: readonly string[],
    options: { cwd?: string; progressPath?: string; title: string },
  ): Promise<{ ok: boolean; output: string; cancelled: boolean }> {
    const progress = this.showArchiveProgress(options.title);
    this.archiveCancel = false;
    const poll = async (): Promise<void> => {
      if (options.progressPath === undefined) return;
      const size = await this.pathSize(options.progressPath);
      progress.update(this.text.archiveProgress.replace("{size}", formatSize(size)));
    };
    try {
      const spawn = this.options.domicile.processes.spawn;
      if (typeof spawn === "function") {
        let handle: SearchProcess | null = null;
        try {
          handle = resultOr<SearchProcess | null>(
            await spawn(
              [...argv],
              options.cwd === undefined ? undefined : { cwd: options.cwd },
            ),
            null,
          );
        } catch {
          handle = null;
        }
        if (handle !== null && typeof handle.kill === "function") {
          this.archiveJob = { kill: () => handle?.kill?.() };
          let done = false;
          const exitPromise = (async () => {
            let result: unknown = null;
            try {
              result = await handle?.exited;
            } catch {
              result = null;
            }
            done = true;
            return resultOr<{ code?: number }>(result, {});
          })();
          const pollPromise = (async () => {
            let tick = 0;
            while (!done && !this.archiveCancel) {
              if (tick % 2 === 0) await poll();
              tick += 1;
              await delay(350);
            }
          })();
          const [stdout, stderr, exit] = await Promise.all([
            readTextStream(handle.stdout),
            readTextStream(handle.stderr),
            exitPromise,
          ]);
          await pollPromise;
          const cancelled = this.archiveCancel;
          const output = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
          const code = typeof exit.code === "number" ? exit.code : undefined;
          return {
            ok: !cancelled && (code === undefined || code === 0),
            output,
            cancelled,
          };
        }
      }
      const result = await this.runChecked(argv, options.cwd);
      return { ok: result.ok && !this.archiveCancel, output: result.output, cancelled: this.archiveCancel };
    } finally {
      this.archiveJob = null;
      progress.close();
    }
  }

  /** Refuse archives that would write outside the fresh target directory. */
  private async archiveSafety(
    entry: Entry,
    tools: ArchiveTools,
    password?: string,
  ): Promise<{ ok: boolean; detail?: string; tool?: ArchiveTool; output?: string; unsafe?: boolean }> {
    let lastOutput = "";
    const candidates = archiveListCandidates(entry.path, tools, password);
    for (const candidate of candidates) {
      const result = await this.runChecked(candidate.argv);
      if (!result.ok || result.output.trim() === "") {
        lastOutput = result.output || lastOutput;
        continue;
      }
      const paths = archiveListPaths(candidate.tool, result.output, entry.path);
      if (
        candidate.tool === "7z" &&
        paths.length === 0 &&
        !/^Path = /m.test(result.output)
      ) {
        lastOutput = result.output;
        continue;
      }
      if (archiveListingHasLinks(result.output)) {
        return {
          ok: false,
          detail: this.text.archiveLinksUnsupported,
          unsafe: true,
        };
      }
      const unsafe = archiveListingUnsafePaths(candidate.tool, result.output, entry.path);
      if (unsafe.length > 0) {
        return {
          ok: false,
          detail: this.text.archiveUnsafePaths.replace(
            "{paths}",
            unsafe.slice(0, 6).join(", "),
          ),
          unsafe: true,
        };
      }
      return { ok: true, tool: candidate.tool, output: result.output };
    }
    return {
      ok: false,
      detail: `${this.text.archiveListFailed}${lastOutput !== "" ? `: ${lastOutput.split(/\r?\n/).filter(Boolean).slice(-2).join(" ")}` : ""}`,
    };
  }

  private async ensureArchiveTools(): Promise<ArchiveTools> {
    if (!this.toolsChecked || this.toolCheckPromise !== null) await this.checkTools();
    return this.archiveTools;
  }

  private async archiveNeedsPassword(entry: Entry, tools: ArchiveTools): Promise<boolean> {
    if (tools["7z"] !== true) return false;
    const result = await this.runChecked([
      "timeout",
      "8",
      "7z",
      "l",
      "-slt",
      "-p",
      "--",
      entry.path,
    ]);
    return archiveLooksEncrypted(result.output);
  }

  private async extract(entry: Entry, dir = this.current): Promise<boolean> {
    if (this.archiveBusy) {
      this.options.notify(this.text.archiveCancelled);
      return false;
    }
    const tools = await this.ensureArchiveTools();
    let password: string | undefined;
    if (await this.archiveNeedsPassword(entry, tools)) {
      const entered = await this.prompt(
        this.text.archivePassword,
        this.text.archivePasswordRequired,
        "",
        this.text.extractHere,
        true,
      );
      if (entered === null || entered === "") return false;
      password = entered;
    }
    let safety = await this.archiveSafety(entry, tools, password);
    if (!safety.ok && password === undefined && archiveLooksEncrypted(safety.detail ?? "")) {
      const entered = await this.prompt(
        this.text.archivePassword,
        this.text.archivePasswordRequired,
        "",
        this.text.extractHere,
        true,
      );
      if (entered !== null && entered !== "") {
        password = entered;
        safety = await this.archiveSafety(entry, tools, password);
      }
    }
    if (!safety.ok) {
      const detail = safety.detail ?? this.text.extractFailed;
      this.options.notify(
        `${safety.unsafe === true ? this.text.archiveUnsafe : this.text.extractFailed}: ${detail}`,
      );
      this.recordHistory("extract", [entry.path], { ok: false, detail });
      return false;
    }

    const target = await this.uniqueTransferTarget(dir, archiveName(entry.name), true);
    const prepared = await this.runChecked(["mkdir", "-p", "--", target]);
    if (!prepared.ok) {
      this.options.notify(`${this.text.extractFailed}: ${prepared.output || this.text.error}`);
      this.recordHistory("extract", [entry.path], {
        target,
        ok: false,
        detail: prepared.output || this.text.error,
      });
      return false;
    }
    this.archiveBusy = true;
    this.archiveCancel = false;
    let extracted = false;
    let cancelled = false;
    let lastOutput = "";
    let used: ArchiveCommand | null = null;
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const candidates = archiveExtractCandidates(entry.path, target, tools, password);
        if (candidates.length === 0) {
          lastOutput = this.text.searchToolUnavailable.replace("{tool}", "7z / bsdtar / unzip / tar");
          break;
        }
        for (const candidate of candidates) {
          const result = await this.runArchiveCommand(candidate.argv, {
            progressPath: target,
            title: this.text.archiveExtracting,
          });
          if (result.cancelled) {
            cancelled = true;
            break;
          }
          if (result.ok) {
            extracted = true;
            used = candidate;
            break;
          }
          lastOutput = result.output || lastOutput;
        }
        if (extracted || cancelled) break;
        if (attempt === 0 && password === undefined && archiveLooksEncrypted(lastOutput)) {
          const entered = await this.prompt(
            this.text.archivePassword,
            this.text.archivePasswordRequired,
            "",
            this.text.extractHere,
            true,
          );
          if (entered === null || entered === "") break;
          password = entered;
          continue;
        }
        break;
      }
    } finally {
      this.archiveBusy = false;
      this.archiveCancel = false;
    }
    if (!extracted) {
      await this.runChecked(["rm", "-rf", "--", target]);
      if (cancelled) {
        this.options.notify(this.text.archiveCancelled);
        this.recordHistory("extract", [entry.path], {
          target,
          ok: false,
          detail: this.text.archiveCancelled,
        });
        return false;
      }
      const detail = lastOutput.split(/\r?\n/).filter(Boolean).slice(-2).join(" ");
      this.options.notify(`${this.text.extractFailed}${detail !== "" ? `: ${detail}` : ""}`);
      this.recordHistory("extract", [entry.path], {
        target,
        ok: false,
        detail: detail || this.text.extractFailed,
      });
      return false;
    }
    this.changed();
    this.recordHistory("extract", [entry.path], { target });
    if (used !== null) {
      this.recordUndo(extractAction(entry.path, target, used.argv, { cwd: used.cwd }));
    }
    this.options.notify(this.text.archiveExtracted.replace("{target}", target));
    if (this.current === dir) await this.go(dir);
    if (this.dual && this.dualPath === dir) await this.goDual(dir);
    return true;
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
    const sources = entries.map((entry) => entry.path);
    let restored = 0;
    for (const entry of entries) {
      let ok = false;
      let output = "";
      if (this.hasGio) {
        const result = await this.runChecked(["gio", "trash", "--restore", entry.path]);
        ok = result.ok;
        output = result.output;
      }
      if (!ok) {
        const fallback = await this.restoreFromTrashInfo(entry);
        ok = fallback.ok;
        output = fallback.output || output;
      }
      if (ok) restored += 1;
      else errors.push(`${entry.name}: ${output || this.text.error}`);
    }
    this.recordHistory("restore", sources, {
      ok: errors.length === 0,
      detail: errors.length === 0 ? undefined : errors.join("; "),
    });
    if (errors.length > 0) this.options.notify(`${this.text.restoreFailed}: ${errors.join("; ")}`);
    if (restored === 0) return;
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  /** Restore without gio by reading the `.trashinfo` written by trashPaths(). */
  private async restoreFromTrashInfo(entry: Entry): Promise<{ ok: boolean; output: string }> {
    try {
      const info = resultOr<string>(
        await this.options.domicile.files.readText(`${this.trashInfoDir}/${entry.name}.trashinfo`),
        "",
      );
      const encoded = /^Path=(.+)$/m.exec(info)?.[1]?.trim() ?? "";
      if (encoded === "") return { ok: false, output: this.text.restoreFailed };
      const original = encoded
        .split("/")
        .map((segment) => decodeURIComponent(segment))
        .join("/");
      const destinationParent = parent(original);
      await this.runChecked(["mkdir", "-p", "--", destinationParent]);
      let destination = original;
      if (await this.pathExists(destination)) {
        destination = await this.uniqueTransferTarget(
          destinationParent,
          baseName(original),
          await this.isDirectory(entry.path),
        );
      }
      const moved = await this.runChecked(["mv", "--", entry.path, destination]);
      if (!moved.ok) return moved;
      await this.runChecked(["rm", "-f", "--", `${this.trashInfoDir}/${entry.name}.trashinfo`]);
      return moved;
    } catch (error) {
      return {
        ok: false,
        output: error instanceof Error ? error.message : String(error),
      };
    }
  }

  private async compress(entries: readonly Entry[]): Promise<void> {
    if (entries.length === 0) return;
    if (this.archiveBusy) {
      this.options.notify(this.text.archiveCancelled);
      return;
    }
    const dir = this.current;
    const first = entries[0];
    const suggested = first === undefined ? "archive.tar.gz" : `${baseName(first.path)}.tar.gz`;
    const name = await this.prompt(this.text.compress, this.text.compressPrompt, suggested);
    if (name === null) return;
    const trimmed = name.trim();
    if (trimmed === "") return;
    if (
      trimmed.includes("/") ||
      trimmed.includes("\\") ||
      trimmed === "." ||
      trimmed === ".."
    ) {
      this.options.notify(this.text.nameRequired);
      return;
    }
    const archiveNameValue = normaliseArchiveName(trimmed);
    if (archiveNameValue !== trimmed) {
      this.options.notify(
        this.text.compressFormatFallback.replace("{name}", archiveNameValue),
      );
    }
    const target = join(dir, archiveNameValue);
    if (await this.pathExists(target)) {
      this.options.notify(
        `${this.text.compressFailed}: ${this.text.undoDestinationBusy.replace("{path}", archiveNameValue)}`,
      );
      return;
    }
    const tools = await this.ensureArchiveTools();
    const candidates = archiveCompressCandidates(
      target,
      dir,
      entries.map((entry) => entry.name),
      tools,
    );
    if (candidates.length === 0) {
      this.options.notify(
        this.text.searchToolUnavailable.replace("{tool}", "7z / zip / tar"),
      );
      return;
    }
    this.archiveBusy = true;
    this.archiveCancel = false;
    let result: { ok: boolean; output: string; cancelled: boolean } = {
      ok: false,
      output: this.text.compressFailed,
      cancelled: false,
    };
    let used: ArchiveCommand | null = null;
    try {
      for (const candidate of candidates) {
        result = await this.runArchiveCommand(candidate.argv, {
          ...(candidate.cwd === undefined ? {} : { cwd: candidate.cwd }),
          progressPath: target,
          title: this.text.archiveCompressing,
        });
        if (result.cancelled) break;
        if (result.ok) {
          used = candidate;
          break;
        }
      }
    } finally {
      this.archiveBusy = false;
      this.archiveCancel = false;
    }
    this.recordHistory(
      "compress",
      entries.map((entry) => entry.path),
      {
        target,
        ok: result.ok,
        detail: result.ok ? undefined : result.output || this.text.compressFailed,
      },
    );
    if (result.cancelled) {
      await this.runChecked(["rm", "-f", "--", target]);
      this.options.notify(this.text.archiveCancelled);
      return;
    }
    if (!result.ok) {
      await this.runChecked(["rm", "-f", "--", target]);
      this.options.notify(`${this.text.compressFailed}: ${result.output || this.text.error}`);
      return;
    }
    if (used !== null) {
      this.recordUndo(
        compressAction(target, used.argv, used.cwd === undefined ? {} : { cwd: used.cwd }),
      );
    }
    this.changed();
    if (this.current === dir) await this.go(dir);
  }

  private quickActionList(entries: readonly Entry[], inTrash: boolean): QuickMenuItem[] {
    const single = entries.length === 1 ? entries[0] : undefined;
    const actions: QuickMenuItem[] = [
      {
        key: "copy",
        label: this.text.copy,
        iconName: "clipboard",
        action: () => this.copySelection(false),
      },
      {
        key: "paste",
        label: this.text.paste,
        iconName: "paste",
        disabled: this.clipboard === null,
        action: () => void this.paste(),
      },
      {
        key: "cut",
        label: this.text.cut,
        iconName: "scissors",
        action: () => this.copySelection(true),
      },
      {
        key: "delete",
        label: inTrash ? this.text.deletePermanent : this.text.moveToTrash,
        iconName: "trash",
        danger: true,
        action: () => void this.removeEntries(entries, inTrash),
      },
    ];
    if (single !== undefined || entries.length > 1) {
      actions.push({
        key: "rename",
        label: entries.length > 1 ? this.text.batchRename : this.text.rename,
        iconName: "pointer",
        action: () => {
          if (entries.length > 1) void this.renameMany(entries);
          else if (single !== undefined) void this.rename(single);
        },
      });
    }
    if (single !== undefined && !single.directory && isArchiveName(single.name)) {
      actions.push({
        key: "extract",
        label: this.text.extractHere,
        iconName: "download",
        action: () => void this.extract(single),
      });
    }
    if (!inTrash) {
      actions.push({
        key: "compress",
        label: this.text.compress,
        iconName: "layers",
        action: () => void this.compress(entries),
      });
    }
    actions.push({
      key: "properties",
      label: this.text.properties,
      iconName: "info",
      action: () => this.showProperties(),
    });
    return actions;
  }

  private quickTiles(
    entries: readonly Entry[],
    inTrash: boolean,
    actions: QuickMenuItem[] = this.quickActionList(entries, inTrash),
  ): HTMLElement | null {
    if (actions.length === 0) return null;
    const ordered = [...actions].sort(
      (first, second) =>
        (this.actionCounts[second.key] ?? 0) - (this.actionCounts[first.key] ?? 0),
    );
    return h(
      "div",
      {
        class: "files-quick-row",
        attrs: { role: "group", "aria-label": this.text.actions },
      },
      ...ordered.slice(0, 6).map((action) =>
        h(
          "button",
          {
            class: `files-quick-tile ${action.danger ? "danger" : ""} ${action.disabled ? "disabled" : ""}`.trim(),
            attrs: {
              type: "button",
              role: "menuitem",
              title: action.label,
              "aria-label": action.label,
              ...(action.disabled ? { disabled: true } : {}),
            },
            on: {
              click: () => {
                if (action.disabled === true) return;
                this.bumpAction(action.key);
                this.closeMenus();
                action.action();
              },
            },
          },
          icon(action.iconName, 15),
          h("span", { text: action.label }),
        ),
      ),
    );
  }

  private sortSubmenu(
    applySort: (sort: "name" | "size" | "modified") => void,
    render: () => void,
  ): HTMLElement {
    const flyout = h("div", {
      class: "files-sort-flyout",
      attrs: { role: "menu", "aria-label": this.text.sortBy },
    });
    let open = false;
    const setOpen = (value: boolean): void => {
      open = value;
      flyout.classList.toggle("open", value);
      trigger.setAttribute("aria-expanded", value ? "true" : "false");
      if (value) {
        flyout.classList.toggle(
          "flip",
          trigger.getBoundingClientRect().right + 200 > window.innerWidth,
        );
        const first = flyout.querySelector<HTMLElement>(".context-item");
        queueMicrotask(() => first?.focus());
      }
    };
    const trigger = h(
      "button",
      {
        class: "context-item files-sort-trigger",
        attrs: {
          type: "button",
          role: "menuitem",
          "aria-haspopup": "menu",
          "aria-expanded": "false",
        },
        on: {
          click: (event) => {
            event.stopPropagation();
            setOpen(!open);
          },
        },
      },
      icon("list", 14),
      h("span", { class: "files-menu-label", text: this.text.sortBy }),
      icon("chevronRight", 13),
    );
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(true);
      } else if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.focus();
      }
    });
    flyout.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        trigger.focus();
      }
    });
    flyout.append(
      h("div", { class: "context-label", text: this.text.sortBy }),
      this.checkItem(this.text.sortName, this.sort === "name", () => applySort("name")),
      this.checkItem(this.text.sortSize, this.sort === "size", () => applySort("size")),
      this.checkItem(this.text.sortModified, this.sort === "modified", () => applySort("modified")),
      h("div", { class: "context-sep" }),
      this.checkItem(this.text.sortAsc, this.sortAsc, () => {
        this.sortAsc = true;
        render();
      }),
      this.checkItem(this.text.sortDesc, !this.sortAsc, () => {
        this.sortAsc = false;
        render();
      }),
    );
    return h("div", { class: "files-sort-entry" }, trigger, flyout);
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
      {
        class: "context-menu files-menu",
        attrs: { role: "menu" },
        style: { left: `${event.clientX}px`, top: `${event.clientY}px` },
      },
      this.quickTiles(entries, inTrash),
      h("div", { class: "context-sep" }),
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
        : this.menuItem(this.text.openArchive, () => void this.openArchive(single)),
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
        ? this.menuItem(this.text.batchRename, () => {
            this.bumpAction("rename");
            void this.renameMany(entries);
          })
        : single === undefined
          ? null
          : this.menuItem(this.text.rename, () => {
              this.bumpAction("rename");
              void this.rename(single);
            }),
      this.menuItem(
        inTrash ? this.text.deletePermanent : this.text.moveToTrash,
        () => {
          this.bumpAction("delete");
          void this.removeEntries(entries, inTrash);
        },
        true,
      ),
      inTrash
        ? null
        : this.menuItem(this.text.deletePermanent, () => {
            this.bumpAction("delete");
            void this.removeEntries(entries, true);
          }, true),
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
      this.sortSubmenu((sort) => this.toggleSort(sort), () => this.renderList()),
      h("div", { class: "context-sep" }),
      this.menuItem(this.text.properties, () => this.showProperties()),
    );
    this.showMenu(menu);
  }

  private emptyMenu(event: MouseEvent): void {
    this.closeMenus();
    const inTrash = this.isTrash();
    const menu = h(
      "div",
      {
        class: "context-menu files-menu",
        attrs: { role: "menu" },
        style: { left: `${event.clientX}px`, top: `${event.clientY}px` },
      },
      inTrash ? null : this.menuItem(this.text.newFolder, () => void this.createFolder()),
      inTrash ? null : this.menuItem(this.text.newFile, () => void this.createFile()),
      inTrash ? null : this.menuItem(this.text.pasteHere, () => this.paste(), false, this.clipboard === null),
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
      this.sortSubmenu((sort) => this.toggleSort(sort), () => this.renderList()),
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
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.closeMenus();
        return;
      }
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
        return;
      }
      const items = [...menu.querySelectorAll<HTMLElement>(
        "button:not([disabled]):not(.files-quick-tile), .files-quick-tile:not([disabled])",
      )].filter((item) => {
        const flyout = item.closest(".files-sort-flyout");
        return flyout === null || flyout.classList.contains("open");
      });
      if (items.length === 0) return;
      event.preventDefault();
      const active = items.indexOf(document.activeElement as HTMLElement);
      const index =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : event.key === "ArrowDown"
              ? (active + 1 + items.length) % items.length
              : (active - 1 + items.length) % items.length;
      items[index]?.focus();
    });
    const close = (event: PointerEvent): void => {
      if (event.target instanceof Node && menu.contains(event.target)) return;
      this.closeMenus();
    };
    this.menuCloser = close;
    document.addEventListener("pointerdown", close, true);
    menu.dataset.closer = "true";
    queueMicrotask(() => {
      menu.querySelector<HTMLElement>(
        ".files-quick-tile:not([disabled]), .context-item:not([disabled])",
      )?.focus();
    });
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
      attrs: {
        type: "button",
        role: "menuitem",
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

  private async statInfo(path: string): Promise<FileStatInfo | null> {
    const result = await this.runChecked(statInfoArgv(path));
    if (!result.ok) return null;
    return parseStatInfo(result.output);
  }

  /** Append the read-only mode/owner/kind rows to a Properties dialog. */
  private renderStatInfo(container: HTMLElement, info: FileStatInfo | null): void {
    const row = (label: string, value: string): void => {
      container.append(h("div", { text: `${label}: ${value}` }));
    };
    if (info === null) {
      row(this.text.permissions, this.text.error);
      return;
    }
    row(this.text.permissions, `${info.symbolic} (${info.octal})`);
    row(this.text.owner, `${info.user} (${info.uid})`);
    row(this.text.group, `${info.group} (${info.gid})`);
    row(this.text.fileKind, info.kind);
    if (info.linkTarget !== undefined) row(this.text.linkTarget, info.linkTarget);
    container.append(
      h("div", { class: "files-props-note", text: this.text.readOnlyNote }),
    );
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
      const permissions = h("div", { class: "files-props-perms" });
      content.append(permissions);
      void this.statInfo(entry.path).then((info) => {
        this.renderStatInfo(permissions, info);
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
    this.recordUndo(createFolderAction(path));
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
    this.recordUndo(createFileAction(path));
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
    this.recordUndo(renameAction(entry.path, target));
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
    const renames: { source: string; target: string }[] = [];
    for (const [index, entry] of entries.entries()) {
      const extension = /\.[^.]+$/.exec(entry.name)?.[0] ?? "";
      const stem = extension === "" ? entry.name : entry.name.slice(0, -extension.length);
      const number = String(index + 1).padStart(width, "0");
      const renamed =
        pattern.replaceAll("{name}", stem).replaceAll("{n}", number) + extension;
      if (renamed === entry.name || renamed.trim() === "") continue;
      const target = join(parent(entry.path), renamed);
      const result = await this.runChecked(["mv", "--", entry.path, target]);
      if (result.ok) renames.push({ source: entry.path, target });
      else failures.push(`${entry.name}: ${result.output || this.text.error}`);
    }
    if (failures.length > 0) {
      this.options.notify(`${this.text.batchRenameFailed}: ${failures.join("; ")}`);
    }
    if (renames.length === 0) return;
    this.recordUndo(renamesAction(renames));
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
    let ok = false;
    let output = "";
    let removed = 0;
    let trashed: string[] = [];
    if (forever) {
      const result = await this.runChecked(["rm", "-rf", "--", ...paths]);
      ok = result.ok;
      output = result.output;
      removed = ok ? paths.length : 0;
    } else {
      const result = await this.trashWithFallback(paths);
      ok = result.ok;
      output = result.output;
      removed = result.done;
      trashed = result.trashed;
    }
    this.recordHistory(forever ? "delete" : "trash", paths, {
      target: forever ? undefined : this.trashDir,
      ok,
      detail: ok ? undefined : output || this.text.error,
    });
    if (forever && removed > 0) {
      // Permanent deletion invalidates every recorded Trash inverse too.
      this.clearUndoHistory();
      this.options.notify(this.text.deleteNoUndo);
    } else if (trashed.length > 0) {
      this.recordUndo(trashAction(trashed));
    }
    if (!ok) {
      this.options.notify(
        `${forever ? this.text.deleteFailed : this.text.trashFailed}: ${output || this.text.error}`,
      );
      if (removed === 0) return;
    }
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  /**
   * Move files to Trash one at a time. `gio trash` is preferred because it
   * integrates with the portal; each failure falls back to the freedesktop
   * Trash layout instead of permanently deleting the file.
   */
  private async trashWithFallback(paths: readonly string[]): Promise<{ ok: boolean; output: string; done: number; trashed: string[] }> {
    let done = 0;
    const pending: string[] = [];
    const trashed: string[] = [];
    const errors: string[] = [];
    for (const path of paths) {
      if (!this.hasGio) {
        pending.push(path);
        continue;
      }
      const result = await this.runChecked(["gio", "trash", "--", path]);
      if (result.ok) {
        done += 1;
        trashed.push(path);
      } else {
        pending.push(path);
        if (result.output !== "") errors.push(result.output);
      }
    }
    if (pending.length === 0) {
      return { ok: errors.length === 0, output: errors.join("; "), done, trashed };
    }
    const fallback = await this.trashPaths(pending);
    return {
      ok: fallback.ok,
      output: fallback.ok
        ? ""
        : [...errors, fallback.output].filter(Boolean).join("; "),
      done: done + fallback.done,
      trashed: [...trashed, ...fallback.trashed],
    };
  }

  /** Freedesktop Trash fallback: Trash/files/<name> + Trash/info/<name>.trashinfo. */
  private async trashPaths(paths: readonly string[]): Promise<{ ok: boolean; output: string; done: number; trashed: string[] }> {
    const locations: TrashPaths = xdgTrashPaths(this.home);
    this.trashDir = locations.files;
    this.trashInfoDir = locations.info;
    const prepared = await this.runChecked([
      "mkdir",
      "-p",
      "--",
      locations.files,
      locations.info,
    ]);
    if (!prepared.ok) {
      return { ok: false, output: prepared.output, done: 0, trashed: [] };
    }
    const failures: string[] = [];
    const trashed: string[] = [];
    const taken = new Set<string>();
    let done = 0;
    for (const path of paths) {
      let plan = planTrashEntry(path, locations, taken);
      let guard = 0;
      while (
        (await this.pathExists(plan.filesPath)) ||
        (await this.pathExists(plan.infoPath))
      ) {
        taken.add(plan.name);
        plan = planTrashEntry(path, locations, taken);
        guard += 1;
        if (guard > 200) break;
      }
      taken.add(plan.name);
      try {
        await this.options.domicile.files.write(plan.infoPath, plan.info);
      } catch (error) {
        failures.push(
          `${baseName(path)}: ${error instanceof Error ? error.message : String(error)}`,
        );
        continue;
      }
      const moved = await this.runChecked(["mv", "--", path, plan.filesPath]);
      if (!moved.ok) {
        await this.runChecked(["rm", "-f", "--", plan.infoPath]);
        failures.push(`${baseName(path)}: ${moved.output || this.text.error}`);
        continue;
      }
      done += 1;
      trashed.push(path);
    }
    return { ok: failures.length === 0, output: failures.join("; "), done, trashed };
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
    await this.runChecked(["mkdir", "-p", "--", this.trashDir, this.trashInfoDir]);
    const files = await this.runChecked([
      "find",
      this.trashDir,
      "-mindepth",
      "1",
      "-delete",
    ]);
    const info = await this.runChecked([
      "find",
      this.trashInfoDir,
      "-mindepth",
      "1",
      "-delete",
    ]);
    const ok = files.ok && info.ok;
    this.recordHistory("emptyTrash", [this.trashDir], {
      ok,
      detail: ok ? undefined : [files.output, info.output].filter(Boolean).join("; "),
    });
    if (!ok) {
      this.options.notify(
        `${this.text.deleteFailed}: ${[files.output, info.output].filter(Boolean).join("; ") || this.text.error}`,
      );
      return;
    }
    this.undoStack = dropTrashActions(this.undoStack);
    this.redoStack = dropTrashActions(this.redoStack);
    this.syncUndoButtons();
    this.changed();
    if (this.current === dir) {
      this.selection.clear();
      this.selected = null;
      await this.go(dir);
    }
  }

  private async paste(): Promise<void> {
    if (this.clipboard === null || this.clipboard.paths.length === 0) return;
    this.bumpAction("paste");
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
      this.recordHistory(
        "sendToDesktop",
        entries.map((entry) => entry.path),
        { target: desktop, ok: failed === 0, detail: failed > 0 ? errors.join("; ") : undefined },
      );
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
    cwd?: string,
  ): Promise<{ ok: boolean; output: string }> {
    try {
      const result = await this.options.domicile.processes.run(
        argv,
        cwd === undefined ? undefined : { cwd },
      );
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

  private prompt(
    title: string,
    placeholder: string,
    value = "",
    confirmText: string = this.text.create,
    password = false,
  ): Promise<string | null> {
    return new Promise((resolve) => {
      const input = h("input", {
        class: "custom-app-search files-prompt-input",
        attrs: {
          type: password ? "password" : "text",
          value,
          placeholder,
          spellcheck: "false",
          autocomplete: password ? "off" : "on",
        },
      }) as HTMLInputElement;
      this.modal(
        title,
        input,
        confirmText,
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

