import { h, icon, replace } from "./dom";
import { urlForPath } from "./wallpaper-picker";
import { IPlayDb, type DbConfig, type DbGame } from "./iplay-db";
import { ShellApi } from "./shell-api";

/**
 * PortProton launcher for Domicile.
 *
 * Everything that touches the host goes through the injected `run(argv)` /
 * `launch(argv)` callbacks. Shell snippets only ever contain quoted paths and
 * fixed command names; user-entered text is never interpolated unquoted.
 */

type Lang = "ru" | "en";

export type PortProtonConfirmOptions = {
  title: string;
  message: string;
  detail?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  acknowledge?: string;
};

export type Options = {
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify: (message: string) => void;
  confirm: (options: PortProtonConfirmOptions) => Promise<boolean>;
  close: () => void;
  launch?: (argv: string[]) => void;
};

type TextMap = Record<string, string>;

const GE_PROTON = "GE-Proton11-12";
const GE_DIR = "GE-PROTON11-12";
const GE_URL =
  "https://github.com/GloriousEggroll/proton-ge-custom/releases/download/GE-Proton11-12/GE-Proton11-12-x86_64.tar.gz";
const DEFAULT_WINE = "PROTON_LG_10-28";

const KEY_RE = /^[A-Za-z0-9_]+$/;
const PREFIX_RE = /^[A-Za-z0-9._-]+$/;
const VERSION_RE = /^[A-Za-z0-9._+-]+$/;
const GAME_EXT = /\.(exe|msi|lnk|bat|cmd|com|reg)$/i;
const CONTROL_RE = /[\0\n\r]/;

const STORE_GAMES = "infinityos.domicile.portproton.games";
const STORE_FOLDERS = "infinityos.domicile.portproton.folders";
const STORE_HIDDEN = "infinityos.domicile.portproton.hidden";
const STORE_META = "infinityos.domicile.istart.meta";

const TEXT: Record<Lang, TextMap> = {
  ru: {
    title: "IPlay",
    subtitle: "Windows-игры, Proton и DB",
    statusReady: "Готово",
    statusUninitialized: "Не инициализирован",
    statusMissing: "Не найден",
    statusChecking: "Проверка…",
    tabGames: "Библиотека",
    tabPrefixes: "Префиксы",
    tabVersions: "Версии",
    tabSettings: "Настройки",
    tabLogs: "Журналы",
    tabDb: "DB",
    refresh: "Обновить",
    refreshAll: "Обновить всё",
    close: "Закрыть",
    cancel: "Отмена",
    save: "Сохранить",
    delete: "Удалить",
    add: "Добавить",
    open: "Открыть",
    openFolder: "Открыть папку",
    loading: "Загрузка…",
    checkAgain: "Проверить снова",
    retry: "Повторить",
    notAvailable: "Недоступно",
    path: "Путь",
    size: "Размер",
    source: "Источник",
    name: "Название",
    unknown: "неизвестно",
    commandFailed: "Команда завершилась с ошибкой: {code}",
    filterAll: "Все игры",
    filterFavorites: "Избранное",
    filterRecent: "Недавние",
    addPanel: "Добавить игру или папку",
    favoriteBadge: "Избранное",
    featuredBadge: "Выбрано",
    gamePage: "Страница игры",
    dbOpen: "DB и конфиги",
    heroHint: "Добавьте обложку и описание на странице игры.",
    lastPlayed: "Последний запуск",
    playCount: "Запусков",
    neverPlayed: "ещё не запускалась",
    backToLibrary: "В библиотеку",
    metaSaved: "Страница игры сохранена",
    sectionMain: "Основное",
    sectionLaunch: "Запуск",
    sectionArt: "Оформление",
    fieldTitle: "Название",
    fieldGenre: "Жанр",
    fieldDeveloper: "Разработчик",
    fieldPublisher: "Издатель",
    fieldRelease: "Дата выхода",
    fieldDescription: "Описание",
    fieldExe: "Исполняемый файл",
    fieldArgs: "Аргументы запуска",
    fieldWorkDir: "Рабочая папка",
    fieldProton: "Версия Proton",
    fieldEnv: "Переменные окружения",
    fieldCover: "Обложка (путь или URL)",
    fieldHero: "Широкий фон (путь или URL)",
    coverPlaceholder: "/home/infinity/... или https://...",
    prefixPlaceholder: "например, default",
    protonPlaceholder: "например, GE-Proton11-12",
    argsHint: "Передаются после .exe.",
    prefixHint: "PW_PREFIX_NAME для этого запуска.",
    protonHint: "PW_WINE_USE для этого запуска.",
    envHint: "По одной строке KEY=VALUE.",
    addGamePlaceholder: "Путь к .exe, .msi, .lnk или .bat",
    addGame: "Добавить игру",
    addFolderPlaceholder: "Путь к папке с играми",
    addFolder: "Добавить папку",
    foldersLabel: "Папки с играми",
    noFolders: "Папки не добавлены",
    searchGames: "Поиск игр…",
    gamesCount: "Игр: {count}",
    emptyGames: "Игры не найдены",
    emptyGamesHint:
      "Добавьте путь к игре или папку вручную — IPlay также покажет ярлыки и файлы из ~/Games, ~/Downloads и ~/PortProton.",
    sourceDesktop: "Ярлык",
    sourceScan: "Файл",
    sourceManual: "Добавлено",
    launch: "Запустить",
    configure: "Настроить",
    removeShortcut: "Удалить ярлык",
    restoreShortcut: "Вернуть",
    hiddenCount: "Скрыто: {count}",
    showHidden: "Показать скрытые",
    resetHidden: "Сбросить скрытые",
    pathMissing: "Файл игры не найден.",
    noExec: "В ярлыке не найден путь к игре. Откройте ярлык через PortProton.",
    jobLaunch: "Запуск: {name}",
    jobConfigure: "Настройка: {name}",
    addedGame: "Игра добавлена",
    addedFolder: "Папка добавлена",
    removedGame: "Игра удалена из списка",
    removedFolder: "Папка удалена из списка",
    removeGameTitle: "Удалить ярлык?",
    removeGameFile: "Файл ярлыка будет удалён: {path}",
    removeGameHidden: "Игра будет скрыта из списка; файлы на диске останутся.",
    removeGameManual: "Игра будет удалена из списка добавленных.",
    removeGameScan: "Игра будет скрыта из результатов поиска; файл на диске останется.",
    removedShortcut: "Ярлык удалён",
    removeFailed: "Не удалось удалить ярлык",
    invalidPath: "Укажите абсолютный путь к файлу.",
    invalidFolder: "Укажите абсолютный путь к папке.",
    folderMissing: "Папка не найдена.",
    fileMissing: "Файл не найден.",
    gamePathHint: "Поддерживаются .exe, .msi, .lnk и .bat.",
    scanFailed: "Не удалось прочитать список игр.",
    desktopUnsupported: "Прямой запуск недоступен для этого ярлыка.",
    prefixCreatePlaceholder: "Имя нового префикса",
    createPrefix: "Создать",
    prefixNameInvalid:
      "Имя может содержать только латинские буквы, цифры, точки, дефисы и подчёркивания.",
    prefixExists: "Префикс уже существует.",
    prefixCreated:
      "Префикс создан. PortProton инициализирует его при первом запуске.",
    prefixCreateFailed: "Не удалось создать префикс.",
    prefixDefault: "По умолчанию",
    emptyPrefixes: "Префиксы не найдены",
    emptyPrefixesHint:
      "Создайте префикс или запустите игру — PortProton создаст окружение автоматически.",
    prefixTools: "Инструменты Wine",
    winecfg: "Winecfg",
    winefile: "Проводник Wine",
    winecmd: "Командная строка Wine",
    winereg: "Редактор реестра",
    uninstaller: "Удаление программ",
    backup: "Резервная копия",
    restore: "Восстановить",
    deletePrefix: "Удалить",
    openPrefixFolder: "Открыть папку",
    prefixDeleteTitle: "Удалить префикс?",
    prefixDeleteMessage:
      "Префикс «{name}» будет удалён без возможности восстановления.",
    prefixDeleteDetail:
      "Все установленные в нём программы и данные будут потеряны.",
    prefixDeleted: "Префикс удалён",
    prefixDeleteFailed: "Не удалось удалить префикс",
    prefixBackupJob: "Резервная копия: {name}",
    prefixRestoreJob: "Восстановление: {name}",
    prefixToolJob: "{tool}: {name}",
    prefixPathMissing: "Префикс не найден.",
    prefixCount: "Префиксов: {count}",
    activeWine: "Wine: {name}",
    installGe: "Установить GE-Proton11-12",
    installGeAgain: "Переустановить GE-Proton11-12",
    geHint:
      "Сборка GloriousEggroll, ~100 МБ. Скачивается в ~/PortProton/data/dist/GE-PROTON11-12.",
    activeVersion: "Активная",
    setDefault: "Сделать активной",
    removeVersion: "Удалить",
    emptyVersions: "Сборки Proton не найдены",
    emptyVersionsHint:
      "Установите GE-Proton11-12 или добавьте сборку в data/dist.",
    versionRemoveTitle: "Удалить сборку?",
    versionRemoveMessage: "Сборка «{name}» будет удалена из data/dist.",
    versionRemoveActive:
      "Эта сборка сейчас активна. Сначала выберите другую, чтобы не сломать запуск игр.",
    versionRemoved: "Сборка удалена",
    versionRemoveFailed: "Не удалось удалить сборку",
    defaultSet: "Активная сборка: {name}",
    defaultSetFailed: "Не удалось изменить активную сборку",
    installTitle: "Установить GE-Proton11-12?",
    installMessage:
      "Сборка будет скачана с GitHub и распакована в ~/PortProton/data/dist/GE-PROTON11-12.",
    installDetail:
      "Требуются curl и tar. Загрузка выполняется в фоне; прогресс виден в правом нижнем углу.",
    installRequires: "Нужны curl и tar.",
    installStarted: "Загрузка GE-Proton11-12 началась.",
    installDone: "GE-Proton11-12 установлен.",
    installFailed: "Не удалось установить GE-Proton11-12",
    downloading: "Скачивание",
    extracting: "Распаковка",
    installJob: "Установка GE-Proton11-12",
    versionCount: "Сборок: {count}",
    defaultVersion: "По умолчанию: {name}",
    sizeLabel: "Размер: {size}",
    versionPath: "Папка: {path}",
    versionInvalid: "Недопустимое имя сборки.",
    installedBadge: "Установлено",
    globalSettings: "Глобальные настройки",
    globalHint:
      "Файл ~/PortProton/data/user.conf. Изменения сохраняются через portproton cli --set-user-conf.",
    defaultLaunch: "Запуск по умолчанию",
    defaultLaunchHint:
      "Эти значения применяются при двойном клике по .exe, если у игры нет собственных настроек.",
    defaultsSaved: "Настройки запуска по умолчанию сохранены",
    defaultsFailed: "Не удалось сохранить настройки",
    keyPlaceholder: "КЛЮЧ",
    valuePlaceholder: "Значение",
    newSetting: "Новая настройка",
    searchSettings: "Поиск по ключам…",
    emptySettings: "Настройки не найдены",
    emptySettingsHint: "Файл user.conf пока пуст. Добавьте первую настройку.",
    settingSaved: "Настройка сохранена",
    settingSaveFailed: "Не удалось сохранить настройку",
    settingDeleteTitle: "Удалить настройку?",
    settingDeleteMessage: "Переменная {key} будет удалена из user.conf.",
    settingDeleted: "Настройка удалена",
    settingDeleteFailed: "Не удалось удалить настройку",
    invalidKey:
      "Ключ может содержать только латинские буквы, цифры и подчёркивания.",
    keyExists: "Такая настройка уже есть — измените её значение.",
    emptyKey: "Укажите имя ключа.",
    perGame: "Настройки игры (.ppdb)",
    perGameHint:
      "Выберите игру, файл которой лежит в ~/PortProton, или укажите путь вручную.",
    selectGame: "Выберите игру…",
    gamePathPlaceholder: "Путь к .exe игры",
    loadGame: "Загрузить",
    gameConfigurator: "Открыть конфигуратор",
    noPpdb: "Файлы .ppdb не найдены",
    noPpdbHint:
      "Откройте «Настроить» у игры — PortProton создаст файл настроек.",
    ppdbMissing: "Файл .ppdb для этой игры ещё не создан.",
    ppdbSaved: "Настройки игры сохранены",
    ppdbSaveFailed: "Не удалось сохранить настройки игры",
    ppdbLoaded: "Настройки загружены",
    ppdbLoadFailed: "Не удалось прочитать .ppdb",
    ppdbPath: "Файл: {path}",
    ppdbDefaultsHint: "Пустые поля не изменяются.",
    fieldWine: "Сборка Proton",
    fieldPrefix: "Префикс",
    fieldMangohud: "MangoHud",
    fieldVkbasalt: "vkBasalt",
    fieldGamescope: "Gamescope",
    fieldGamemode: "GameMode",
    fieldWindows: "Версия Windows",
    fieldVulkan: "Vulkan",
    fieldLaunchParams: "Параметры запуска",
    fieldDll: "Переопределения DLL (WINEDLLOVERRIDES)",
    fieldUnset: "По умолчанию",
    presets: "Пресеты Proton",
    presetsHint:
      "Файлы из ~/PortProton/data/scripts/portwine_db. Пресет можно применить к глобальным настройкам или к выбранной игре.",
    emptyPresets: "Пресеты не найдены",
    presetPreview: "Предпросмотр пресета",
    presetSelect: "Выберите пресет, чтобы посмотреть содержимое.",
    applyGlobal: "Применить глобально",
    applyGame: "Применить к игре",
    presetInvalid: "В пресете не найдено пар КЛЮЧ=ЗНАЧЕНИЕ.",
    presetApplyTitle: "Применить пресет?",
    presetApplyGlobalMessage:
      "Настройки из «{name}» будут записаны в user.conf.",
    presetApplyGameMessage:
      "Настройки из «{name}» будут записаны в .ppdb игры «{game}».",
    presetAppliedGlobal: "Пресет применён к user.conf",
    presetAppliedGame: "Пресет применён к игре",
    presetApplyFailed: "Не удалось применить пресет",
    presetGameRequired: "Сначала выберите игру в разделе .ppdb.",
    presetFile: "Файл: {path}",
    presetKeys: "Пар: {count}",
    presetOpenFolder: "Открыть папку пресетов",
    settingsFile: "Файл: {path}",
    reload: "Перезагрузить",
    windowsHint: "Например: win10, win7, winxp",
    valueNotSet: "Не задано",
    mainLog: "PortProton.log",
    debugLog: "scripts-debug.log",
    refreshLog: "Обновить",
    logMissing: "Файл журнала не найден или пуст.",
    logMeta: "{lines} строк · {size} · {time}",
    logPath: "Файл: {path}",
    logOpenFolder: "Открыть папку журналов",
    logTabMain: "Основной",
    logTabDebug: "Отладка",
    firstRunTitle: "IPlay не готов",
    firstRunMissingBinary:
      "PortProton не найден. Установите PortProton 1.7.5 или новее, затем нажмите «Проверить снова».",
    firstRunMissingData:
      "PortProton установлен, но каталог ~/PortProton ещё не создан. Запустите инициализацию, чтобы создать данные и скачать компоненты.",
    firstRunBootstrap: "Инициализировать IPlay",
    firstRunInstaller: "Открыть установщик IPlay",
    firstRunCheck: "Проверить снова",
    firstRunInstallHint: "Пакет portproton должен быть доступен в системе.",
    firstRunPaths: "Обнаруженные пути",
    firstRunBinary: "portproton",
    firstRunData: "~/PortProton",
    firstRunConfig: "~/.config/PortProton.conf",
    firstRunPresent: "есть",
    firstRunAbsent: "нет",
    firstRunBootstrapTitle: "Инициализировать IPlay?",
    firstRunBootstrapMessage:
      "Будет выполнен portproton --initial. Он может скачать компоненты и занять несколько минут.",
    firstRunBootstrapDetail:
      "Процесс идёт в фоне; интерфейс остаётся отзывчивым.",
    installerTitle: "Открыть установщик PortProton?",
    installerMessage:
      "Будет запущен PortProton без аргументов. Может открыться окно установщика.",
    installerConfirm: "Открыть",
    installerStarted: "Установщик PortProton запущен.",
    installerDone: "Установщик PortProton закрыт.",
    installerFailed: "Установщик PortProton завершился с ошибкой.",
    bootstrapStarted: "Инициализация PortProton началась.",
    bootstrapDone: "Инициализация завершена.",
    bootstrapFailed: "Инициализация завершилась с ошибкой.",
    bootstrapJob: "Инициализация PortProton",
    installerJob: "Установщик PortProton",
    binaryRequired: "Сначала установите PortProton.",
    notReadyTitle: "IPlay не готов",
    notReadyMessage:
      "Сначала завершите инициализацию на вкладке «Игры».",
    jobRunning: "Выполняется…",
    jobStarted: "Запущено",
    jobDone: "Готово",
    jobFailed: "Ошибка",
    jobExit: "Код выхода: {code}",
    jobHide: "Скрыть",
    downloadSize: "Скачано: {size}",
  },
  en: {
    title: "IPlay",
    subtitle: "Windows games, Proton and DB",
    statusReady: "Ready",
    statusUninitialized: "Not initialized",
    statusMissing: "Not found",
    statusChecking: "Checking…",
    tabGames: "Library",
    tabPrefixes: "Prefixes",
    tabVersions: "Versions",
    tabSettings: "Settings",
    tabLogs: "Logs",
    tabDb: "DB",
    refresh: "Refresh",
    refreshAll: "Refresh all",
    close: "Close",
    cancel: "Cancel",
    save: "Save",
    delete: "Delete",
    add: "Add",
    open: "Open",
    openFolder: "Open folder",
    loading: "Loading…",
    checkAgain: "Check again",
    retry: "Retry",
    notAvailable: "Not available",
    path: "Path",
    size: "Size",
    source: "Source",
    name: "Name",
    unknown: "unknown",
    commandFailed: "Command exited with code {code}",
    filterAll: "All games",
    filterFavorites: "Favorites",
    filterRecent: "Recent",
    addPanel: "Add a game or folder",
    favoriteBadge: "Favorite",
    featuredBadge: "Featured",
    gamePage: "Game page",
    dbOpen: "DB & configs",
    heroHint: "Add cover art and a description on the game page.",
    lastPlayed: "Last played",
    playCount: "Launches",
    neverPlayed: "never launched",
    backToLibrary: "Back to library",
    metaSaved: "Game page saved",
    sectionMain: "General",
    sectionLaunch: "Launch",
    sectionArt: "Artwork",
    fieldTitle: "Title",
    fieldGenre: "Genre",
    fieldDeveloper: "Developer",
    fieldPublisher: "Publisher",
    fieldRelease: "Release date",
    fieldDescription: "Description",
    fieldExe: "Executable",
    fieldArgs: "Launch arguments",
    fieldWorkDir: "Working folder",
    fieldProton: "Proton version",
    fieldEnv: "Environment variables",
    fieldCover: "Cover (path or URL)",
    fieldHero: "Wide background (path or URL)",
    coverPlaceholder: "/home/infinity/... or https://...",
    prefixPlaceholder: "for example, default",
    protonPlaceholder: "for example, GE-Proton11-12",
    argsHint: "Passed after the .exe.",
    prefixHint: "PW_PREFIX_NAME for this launch.",
    protonHint: "PW_WINE_USE for this launch.",
    envHint: "One KEY=VALUE per line.",
    addGamePlaceholder: "Path to .exe, .msi, .lnk or .bat",
    addGame: "Add game",
    addFolderPlaceholder: "Path to a game folder",
    addFolder: "Add folder",
    foldersLabel: "Game folders",
    noFolders: "No folders added",
    searchGames: "Search games…",
    gamesCount: "Games: {count}",
    emptyGames: "No games found",
    emptyGamesHint:
      "Add a game path or folder manually — IPlay also lists shortcuts and files from ~/Games, ~/Downloads and ~/PortProton.",
    sourceDesktop: "Shortcut",
    sourceScan: "File",
    sourceManual: "Added",
    launch: "Launch",
    configure: "Configure",
    removeShortcut: "Remove shortcut",
    restoreShortcut: "Restore",
    hiddenCount: "Hidden: {count}",
    showHidden: "Show hidden",
    resetHidden: "Reset hidden",
    pathMissing: "The game file was not found.",
    noExec: "No game path was found in this shortcut. Open it through IPlay.",
    jobLaunch: "Launching: {name}",
    jobConfigure: "Configuring: {name}",
    addedGame: "Game added",
    addedFolder: "Folder added",
    removedGame: "Game removed from the list",
    removedFolder: "Folder removed from the list",
    removeGameTitle: "Remove shortcut?",
    removeGameFile: "The shortcut file will be deleted: {path}",
    removeGameHidden: "The game will be hidden from the list; files on disk stay untouched.",
    removeGameManual: "The game will be removed from the added list.",
    removeGameScan: "The game will be hidden from scan results; the file on disk stays untouched.",
    removedShortcut: "Shortcut removed",
    removeFailed: "Could not remove the shortcut",
    invalidPath: "Enter an absolute path to a file.",
    invalidFolder: "Enter an absolute path to a folder.",
    folderMissing: "Folder not found.",
    fileMissing: "File not found.",
    gamePathHint: "Supported: .exe, .msi, .lnk and .bat.",
    scanFailed: "Could not read the game list.",
    desktopUnsupported: "Direct launch is not available for this shortcut.",
    prefixCreatePlaceholder: "New prefix name",
    createPrefix: "Create",
    prefixNameInvalid:
      "The name may contain only Latin letters, digits, dots, dashes and underscores.",
    prefixExists: "The prefix already exists.",
    prefixCreated:
      "Prefix created. PortProton initializes it on the first launch.",
    prefixCreateFailed: "Could not create the prefix.",
    prefixDefault: "Default",
    emptyPrefixes: "No prefixes found",
    emptyPrefixesHint:
      "Create a prefix or launch a game — PortProton will create the environment automatically.",
    prefixTools: "Wine tools",
    winecfg: "Winecfg",
    winefile: "Wine file manager",
    winecmd: "Wine command line",
    winereg: "Registry editor",
    uninstaller: "Uninstall programs",
    backup: "Back up",
    restore: "Restore",
    deletePrefix: "Delete",
    openPrefixFolder: "Open folder",
    prefixDeleteTitle: "Delete prefix?",
    prefixDeleteMessage: "Prefix “{name}” will be deleted permanently.",
    prefixDeleteDetail: "All programs and data installed in it will be lost.",
    prefixDeleted: "Prefix deleted",
    prefixDeleteFailed: "Could not delete the prefix",
    prefixBackupJob: "Backing up prefix: {name}",
    prefixRestoreJob: "Restoring prefix: {name}",
    prefixToolJob: "{tool}: {name}",
    prefixPathMissing: "The prefix was not found.",
    prefixCount: "Prefixes: {count}",
    activeWine: "Wine: {name}",
    installGe: "Install GE-Proton11-12",
    installGeAgain: "Reinstall GE-Proton11-12",
    geHint:
      "GloriousEggroll build, ~100 MB. Extracted to ~/PortProton/data/dist/GE-PROTON11-12.",
    activeVersion: "Active",
    setDefault: "Make active",
    removeVersion: "Remove",
    emptyVersions: "No Proton builds found",
    emptyVersionsHint:
      "Install GE-Proton11-12 or add a build to data/dist.",
    versionRemoveTitle: "Remove build?",
    versionRemoveMessage: "Build “{name}” will be removed from data/dist.",
    versionRemoveActive:
      "This build is currently active. Select another build first so games keep working.",
    versionRemoved: "Build removed",
    versionRemoveFailed: "Could not remove the build",
    defaultSet: "Active build: {name}",
    defaultSetFailed: "Could not change the active build",
    installTitle: "Install GE-Proton11-12?",
    installMessage:
      "The build will be downloaded from GitHub and extracted to ~/PortProton/data/dist/GE-PROTON11-12.",
    installDetail:
      "curl and tar are required. The download runs in the background; progress appears in the bottom-right corner.",
    installRequires: "curl and tar are required.",
    installStarted: "GE-Proton11-12 download started.",
    installDone: "GE-Proton11-12 installed.",
    installFailed: "Could not install GE-Proton11-12",
    downloading: "Downloading",
    extracting: "Extracting",
    installJob: "Installing GE-Proton11-12",
    versionCount: "Builds: {count}",
    defaultVersion: "Default: {name}",
    sizeLabel: "Size: {size}",
    versionPath: "Folder: {path}",
    versionInvalid: "Invalid build name.",
    installedBadge: "Installed",
    globalSettings: "Global settings",
    globalHint:
      "File ~/PortProton/data/user.conf. Changes are saved through portproton cli --set-user-conf.",
    defaultLaunch: "Default launch",
    defaultLaunchHint:
      "These values are used when an .exe is double-clicked and the game has no settings of its own.",
    defaultsSaved: "Default launch settings saved",
    defaultsFailed: "Could not save the settings",
    keyPlaceholder: "KEY",
    valuePlaceholder: "Value",
    newSetting: "New setting",
    searchSettings: "Search keys…",
    emptySettings: "No settings found",
    emptySettingsHint: "user.conf is empty. Add the first setting.",
    settingSaved: "Setting saved",
    settingSaveFailed: "Could not save the setting",
    settingDeleteTitle: "Delete setting?",
    settingDeleteMessage: "Variable {key} will be removed from user.conf.",
    settingDeleted: "Setting deleted",
    settingDeleteFailed: "Could not delete the setting",
    invalidKey: "The key may contain only Latin letters, digits and underscores.",
    keyExists: "This setting already exists — edit its value.",
    emptyKey: "Enter a key name.",
    perGame: "Game settings (.ppdb)",
    perGameHint:
      "Choose a game stored in ~/PortProton, or enter its path manually.",
    selectGame: "Choose a game…",
    gamePathPlaceholder: "Path to the game .exe",
    loadGame: "Load",
    gameConfigurator: "Open configurator",
    noPpdb: "No .ppdb files found",
    noPpdbHint: "Open Configure for a game — PortProton will create the settings file.",
    ppdbMissing: "The .ppdb file for this game has not been created yet.",
    ppdbSaved: "Game settings saved",
    ppdbSaveFailed: "Could not save the game settings",
    ppdbLoaded: "Settings loaded",
    ppdbLoadFailed: "Could not read the .ppdb file",
    ppdbPath: "File: {path}",
    ppdbDefaultsHint: "Empty fields are left unchanged.",
    fieldWine: "Proton build",
    fieldPrefix: "Prefix",
    fieldMangohud: "MangoHud",
    fieldVkbasalt: "vkBasalt",
    fieldGamescope: "Gamescope",
    fieldGamemode: "GameMode",
    fieldWindows: "Windows version",
    fieldVulkan: "Vulkan",
    fieldLaunchParams: "Launch parameters",
    fieldDll: "DLL overrides (WINEDLLOVERRIDES)",
    fieldUnset: "Default",
    presets: "Proton presets",
    presetsHint:
      "Files from ~/PortProton/data/scripts/portwine_db. A preset can be applied globally or to the selected game.",
    emptyPresets: "No presets found",
    presetPreview: "Preset preview",
    presetSelect: "Choose a preset to preview its contents.",
    applyGlobal: "Apply globally",
    applyGame: "Apply to game",
    presetInvalid: "No KEY=VALUE pairs were found in the preset.",
    presetApplyTitle: "Apply preset?",
    presetApplyGlobalMessage:
      "Settings from “{name}” will be written to user.conf.",
    presetApplyGameMessage:
      "Settings from “{name}” will be written to the .ppdb of “{game}”.",
    presetAppliedGlobal: "Preset applied to user.conf",
    presetAppliedGame: "Preset applied to the game",
    presetApplyFailed: "Could not apply the preset",
    presetGameRequired: "Choose a game in the .ppdb section first.",
    presetFile: "File: {path}",
    presetKeys: "Pairs: {count}",
    presetOpenFolder: "Open presets folder",
    settingsFile: "File: {path}",
    reload: "Reload",
    windowsHint: "For example: win10, win7, winxp",
    valueNotSet: "Not set",
    mainLog: "PortProton.log",
    debugLog: "scripts-debug.log",
    refreshLog: "Refresh",
    logMissing: "The log file was not found or is empty.",
    logMeta: "{lines} lines · {size} · {time}",
    logPath: "File: {path}",
    logOpenFolder: "Open logs folder",
    logTabMain: "Main",
    logTabDebug: "Debug",
    firstRunTitle: "IPlay is not ready",
    firstRunMissingBinary:
      "PortProton was not found. Install PortProton 1.7.5 or newer, then press “Check again”.",
    firstRunMissingData:
      "PortProton is installed, but ~/PortProton does not exist yet. Run the initializer to create data and download components.",
    firstRunBootstrap: "Initialize IPlay",
    firstRunInstaller: "Open IPlay installer",
    firstRunCheck: "Check again",
    firstRunInstallHint: "The portproton package must be available on the system.",
    firstRunPaths: "Detected paths",
    firstRunBinary: "portproton",
    firstRunData: "~/PortProton",
    firstRunConfig: "~/.config/PortProton.conf",
    firstRunPresent: "present",
    firstRunAbsent: "missing",
    firstRunBootstrapTitle: "Initialize IPlay?",
    firstRunBootstrapMessage:
      "portproton --initial will run. It may download components and take several minutes.",
    firstRunBootstrapDetail:
      "The process runs in the background; the interface stays responsive.",
    installerTitle: "Open the PortProton installer?",
    installerMessage:
      "PortProton will start without arguments. An installer window may open.",
    installerConfirm: "Open",
    installerStarted: "PortProton installer started.",
    installerDone: "PortProton installer closed.",
    installerFailed: "PortProton installer exited with an error.",
    bootstrapStarted: "PortProton initialization started.",
    bootstrapDone: "Initialization finished.",
    bootstrapFailed: "Initialization failed.",
    bootstrapJob: "PortProton initialization",
    installerJob: "PortProton installer",
    binaryRequired: "Install PortProton first.",
    notReadyTitle: "IPlay is not ready",
    notReadyMessage: "Finish initialization on the Games tab first.",
    jobRunning: "Running…",
    jobStarted: "Started",
    jobDone: "Done",
    jobFailed: "Failed",
    jobExit: "Exit code: {code}",
    jobHide: "Hide",
    downloadSize: "Downloaded: {size}",
  },
};

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;
const shJoin = (argv: readonly string[]): string => argv.map(shq).join(" ");

const base64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const decodeBase64Utf8 = (value: string): string => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new TextDecoder().decode(bytes);
};

const baseName = (path: string): string => {
  const trimmed = path.replace(/[/\\]+$/, "");
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return index >= 0 ? trimmed.slice(index + 1) : trimmed;
};

const dirName = (path: string): string => {
  const trimmed = path.replace(/[/\\]+$/, "");
  const index = Math.max(trimmed.lastIndexOf("/"), trimmed.lastIndexOf("\\"));
  return index > 0 ? trimmed.slice(0, index) : trimmed;
};

const stripExtension = (name: string): string => name.replace(/\.[^.]+$/, "");

const formatBytes = (bytes: number): string => {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[unit] ?? "B"}`;
};

const formatKb = (kb: number): string => formatBytes(kb * 1024);

const formatDate = (seconds: number, lang: Lang): string => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "—";
  return new Date(seconds * 1000).toLocaleString(lang === "ru" ? "ru-RU" : "en-US");
};

const stripQuotes = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.length >= 2) {
    const first = trimmed[0];
    const last = trimmed[trimmed.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
};

const parseAssignments = (text: string): Map<string, string> => {
  const values = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (
      line === "" ||
      line.startsWith("#") ||
      line.startsWith(";") ||
      line.startsWith("[")
    ) {
      continue;
    }
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const equals = line.indexOf("=");
    if (equals <= 0) continue;
    const key = line.slice(0, equals).trim();
    if (!KEY_RE.test(key)) continue;
    let value = line.slice(equals + 1).trim();
    if (value.endsWith(";")) value = value.slice(0, -1).trim();
    values.set(key, stripQuotes(value));
  }
  return values;
};

const tokenizeExec = (exec: string): string[] => {
  const tokens: string[] = [];
  let current = "";
  let quote: string | null = null;
  for (let index = 0; index < exec.length; index += 1) {
    const char = exec[index] ?? "";
    if (char === "\\" && index + 1 < exec.length && /[\s"']/.test(exec[index + 1] ?? "")) {
      current += exec[index + 1] ?? "";
      index += 1;
      continue;
    }
    if (quote !== null) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (/\s/.test(char)) {
      if (current !== "") {
        tokens.push(current);
        current = "";
      }
      continue;
    }
    current += char;
  }
  if (current !== "") tokens.push(current);
  return tokens;
};

const extractExecutable = (
  exec: string,
  workingDir: string,
  home: string,
): string => {
  for (const raw of tokenizeExec(exec)) {
    if (raw.includes("%")) continue;
    let candidate = raw;
    if (candidate.startsWith("file://")) {
      try {
        candidate = decodeURIComponent(candidate.slice(7));
      } catch {
        continue;
      }
    }
    if (candidate.startsWith("~/")) candidate = `${home}/${candidate.slice(2)}`;
    if (!candidate.startsWith("/") && !/^[A-Za-z]:[\\/]/.test(candidate)) {
      if (!workingDir.startsWith("/")) continue;
      candidate = `${workingDir.replace(/\/+$/, "")}/${candidate}`;
    }
    if (GAME_EXT.test(candidate)) return candidate;
  }
  return "";
};

const isTruthy = (value: string | undefined): boolean =>
  value !== undefined && /^(1|true|yes|on)$/i.test(value.trim());

type GameSource = "desktop" | "scan" | "manual";

type GameEntry = {
  id: string;
  name: string;
  exePath: string;
  desktopPath: string;
  desktopExec: string;
  folder: string;
  iconHint: string;
  size: number;
  source: GameSource;
};

/** Per-game page data the user fills in; keyed by executable path. */
type GameMeta = {
  title: string;
  description: string;
  developer: string;
  publisher: string;
  genre: string;
  releaseDate: string;
  cover: string;
  hero: string;
  launchArgs: string;
  workDir: string;
  prefix: string;
  proton: string;
  env: string;
  favorite: boolean;
  lastPlayed: number;
  playCount: number;
};

const EMPTY_META: GameMeta = {
  title: "",
  description: "",
  developer: "",
  publisher: "",
  genre: "",
  releaseDate: "",
  cover: "",
  hero: "",
  launchArgs: "",
  workDir: "",
  prefix: "",
  proton: "",
  env: "",
  favorite: false,
  lastPlayed: 0,
  playCount: 0,
};

type PrefixEntry = { name: string; sizeKb: number };
type VersionEntry = { name: string; sizeKb: number };
type ConfEntry = { key: string; value: string };
type PpdbGame = { exePath: string; ppdbPath: string; name: string };
type PresetEntry = { name: string; path: string };

type Tab = "games" | "db" | "prefixes" | "versions" | "settings" | "logs";
type JobKind =
  | "install"
  | "launch"
  | "configure"
  | "bootstrap"
  | "installer"
  | "prefix"
  | "download";

type Job = {
  id: string;
  title: string;
  kind: JobKind;
  statusPath: string;
  progressPath: string;
  pidPath: string;
  logPath: string;
  startedAt: number;
  transientMs: number;
  total: number;
  bytes: number;
  phase: string;
  percent: number;
  finished: boolean;
  code: number;
  logTail: string;
  notifyOnDone: boolean;
  onDone?: (code: number) => void;
};

type JobView = {
  root: HTMLElement;
  fill: HTMLElement;
  bar: HTMLElement;
  status: HTMLElement;
  meta: HTMLElement;
  close: HTMLButtonElement;
};

type PrefixFlag =
  | "--winecfg"
  | "--winefile"
  | "--winecmd"
  | "--winereg"
  | "--wine_uninstaller"
  | "--backup-prefix"
  | "--restore-prefix";

type PpdbField = {
  key: string;
  label: string;
  kind: "wine" | "prefix" | "bool" | "text";
  placeholder?: string;
};

const PPDB_FIELDS: readonly PpdbField[] = [
  { key: "PW_WINE_USE", label: "fieldWine", kind: "wine" },
  { key: "PW_PREFIX_NAME", label: "fieldPrefix", kind: "prefix" },
  { key: "PW_MANGOHUD", label: "fieldMangohud", kind: "bool" },
  { key: "PW_VKBASALT", label: "fieldVkbasalt", kind: "bool" },
  { key: "PW_GAMESCOPE", label: "fieldGamescope", kind: "bool" },
  { key: "PW_USE_GAMEMODE", label: "fieldGamemode", kind: "bool" },
  {
    key: "PW_WINDOWS_VER",
    label: "fieldWindows",
    kind: "text",
    placeholder: "win10",
  },
  { key: "PW_VULKAN_USE", label: "fieldVulkan", kind: "bool" },
  { key: "LAUNCH_PARAMETERS", label: "fieldLaunchParams", kind: "text" },
  { key: "WINEDLLOVERRIDES", label: "fieldDll", kind: "text" },
];

const EXIT_MARKER = "__PP_EXIT__";

export class PortProtonApp {
  private readonly options: Options;
  private readonly text: TextMap;
  private readonly root: HTMLElement;
  private readonly tabsBar: HTMLElement;
  private readonly content: HTMLElement;
  private readonly jobsDock: HTMLElement;
  private readonly statusPill: HTMLElement;

  private home = "";
  private ready = false;
  private binaryPresent = false;
  private dataPresent = false;
  private configPresent = false;
  private yadPresent = false;
  private envChecked = false;
  private tab: Tab = "games";
  private dbApp: IPlayDb | null = null;
  private selectedGamePath = "";
  private navToken = 0;

  private games: GameEntry[] = [];
  private prefixes: PrefixEntry[] = [];
  private versions: VersionEntry[] = [];
  private conf: ConfEntry[] = [];
  private ppdbGames: PpdbGame[] = [];
  private presets: PresetEntry[] = [];
  private manualGames: string[] = [];
  private folders: string[] = [];
  private hidden: string[] = [];
  private meta: Record<string, GameMeta> = {};
  private gameFilterMode: "all" | "favorites" | "recent" = "all";
  private activeWine = DEFAULT_WINE;
  private defaultPrefix = "";
  private gameFilter = "";
  private confFilter = "";
  private logKind: "main" | "debug" = "main";
  private selectedPpdb = "";
  private ppdbValues = new Map<string, string>();
  private selectedPreset = "";
  private presetText = "";
  private presetValues = new Map<string, string>();
  private presetsBusy = false;

  private gameListEl: HTMLElement | null = null;
  private gameHeroEl: HTMLElement | null = null;
  private gamesCountEl: HTMLElement | null = null;
  private confRowsEl: HTMLElement | null = null;
  private ppdbFormEl: HTMLElement | null = null;
  private presetListEl: HTMLElement | null = null;
  private presetPreviewEl: HTMLElement | null = null;

  private jobs: Job[] = [];
  private readonly shellApi: ShellApi;
  private jobViews = new Map<string, JobView>();
  private jobsTimer: number | null = null;
  private jobsTicking = false;
  private jobSeq = 0;

  constructor(options: Options) {
    this.options = options;
    this.shellApi = new ShellApi({ run: (argv) => options.run(argv) });
    this.text = TEXT[options.lang] ?? TEXT.en;
    this.loadStoredLists();
    this.loadMeta();

    this.root = h("div", { class: "pp-app" });
    this.statusPill = h("span", { class: "pp-pill" });
    this.tabsBar = h("nav", { class: "pp-tabs", attrs: { role: "tablist" } });
    this.content = h("main", { class: "pp-content" });
    this.jobsDock = h("div", {
      class: "pp-jobs",
      attrs: { "aria-live": "polite" },
    });
    this.jobsDock.hidden = true;
    this.build();
    this.updateTabs();
  }

  element(): HTMLElement {
    return this.root;
  }

  destroy(): void {
    this.dbApp?.destroy();
    this.stopJobsTimer();
    this.jobs = [];
    this.jobViews.clear();
  }

  async open(): Promise<void> {
    await this.checkEnvironment();
    this.updateHeaderStatus();
    await this.activateTab(this.tab, true);
  }

  private tr(key: string, vars?: Record<string, string | number>): string {
    let value = this.text[key] ?? key;
    if (vars !== undefined) {
      for (const [name, replacement] of Object.entries(vars)) {
        value = value.split(`{${name}}`).join(String(replacement));
      }
    }
    return value;
  }

  private get ppRoot(): string {
    return this.home === "" ? "" : `${this.home}/PortProton`;
  }

  private get dataRoot(): string {
    return this.ppRoot === "" ? "" : `${this.ppRoot}/data`;
  }

  private get prefixRoot(): string {
    return this.dataRoot === "" ? "" : `${this.dataRoot}/prefixes`;
  }

  private get distRoot(): string {
    return this.dataRoot === "" ? "" : `${this.dataRoot}/dist`;
  }

  private get userConfPath(): string {
    return this.dataRoot === "" ? "" : `${this.dataRoot}/user.conf`;
  }

  private get presetRoot(): string {
    return this.dataRoot === "" ? "" : `${this.dataRoot}/scripts/portwine_db`;
  }

  private get logPath(): string {
    if (this.ppRoot === "") return "";
    return this.logKind === "main"
      ? `${this.ppRoot}/PortProton.log`
      : `${this.ppRoot}/scripts-debug.log`;
  }

  private get cacheDir(): string {
    return this.home === "" ? "" : `${this.home}/.cache/domicile/portproton`;
  }

  private build(): void {
    const refresh = h(
      "button",
      {
        class: "pp-icon-button",
        attrs: {
          type: "button",
          title: this.tr("refreshAll"),
          "aria-label": this.tr("refreshAll"),
        },
        on: { click: () => void this.recheckAndRefresh() },
      },
      icon("refresh", 16),
    );
    const close = h(
      "button",
      {
        class: "pp-icon-button",
        attrs: {
          type: "button",
          title: this.tr("close"),
          "aria-label": this.tr("close"),
        },
        on: { click: () => this.options.close() },
      },
      icon("close", 16),
    );
    const header = h(
      "header",
      { class: "pp-header" },
      h(
        "div",
        { class: "pp-brand" },
        h("span", { class: "pp-brand-icon" }, icon("play", 17)),
        h(
          "div",
          { class: "pp-brand-copy" },
          h("b", { text: this.tr("title") }),
          h("span", { class: "pp-subtitle", text: this.tr("subtitle") }),
        ),
      ),
      h("span", { class: "pp-header-spacer" }),
      this.statusPill,
      refresh,
      close,
    );
    this.statusPill.textContent = this.tr("statusChecking");

    const tabs: { id: Tab; iconName: string; label: string }[] = [
      { id: "games", iconName: "play", label: this.tr("tabGames") },
      { id: "db", iconName: "database", label: this.tr("tabDb") },
      { id: "prefixes", iconName: "layers", label: this.tr("tabPrefixes") },
      { id: "versions", iconName: "download", label: this.tr("tabVersions") },
      { id: "settings", iconName: "settings", label: this.tr("tabSettings") },
      { id: "logs", iconName: "terminal", label: this.tr("tabLogs") },
    ];
    for (const tab of tabs) {
      const button = h(
        "button",
        {
          class: "pp-tab",
          attrs: {
            type: "button",
            role: "tab",
            "aria-selected": "false",
            "data-tab": tab.id,
          },
          on: { click: () => void this.activateTab(tab.id) },
        },
        icon(tab.iconName, 15),
        h("span", { text: tab.label }),
      );
      this.tabsBar.append(button);
    }

    this.root.append(header, this.tabsBar, this.content, this.jobsDock);
  }

  private loadStoredLists(): void {
    const read = (key: string): string[] => {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return [];
        const parsed = JSON.parse(raw) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed.filter((item): item is string => typeof item === "string");
      } catch {
        return [];
      }
    };
    this.manualGames = read(STORE_GAMES).filter(
      (path) => path.startsWith("/") && !CONTROL_RE.test(path) && GAME_EXT.test(path),
    );
    this.folders = read(STORE_FOLDERS).filter(
      (path) =>
        path.startsWith("/") &&
        !CONTROL_RE.test(path) &&
        path.replace(/\/+$/, "") !== "",
    );
    this.hidden = read(STORE_HIDDEN).map((path) => path.toLowerCase());
  }

  private saveStoredLists(): void {
    try {
      localStorage.setItem(STORE_GAMES, JSON.stringify(this.manualGames));
      localStorage.setItem(STORE_FOLDERS, JSON.stringify(this.folders));
      localStorage.setItem(STORE_HIDDEN, JSON.stringify(this.hidden));
    } catch {
      // Local storage is optional.
    }
  }

  private loadMeta(): void {
    try {
      const raw = localStorage.getItem(STORE_META);
      if (raw === null) return;
      const parsed = JSON.parse(raw) as unknown;
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return;
      const result: Record<string, GameMeta> = {};
      for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
        if (value === null || typeof value !== "object" || Array.isArray(value)) continue;
        const item = value as Record<string, unknown>;
        const text = (name: keyof GameMeta): string =>
          typeof item[name] === "string" ? (item[name] as string) : "";
        result[key] = {
          title: text("title"),
          description: text("description"),
          developer: text("developer"),
          publisher: text("publisher"),
          genre: text("genre"),
          releaseDate: text("releaseDate"),
          cover: text("cover"),
          hero: text("hero"),
          launchArgs: text("launchArgs"),
          workDir: text("workDir"),
          prefix: text("prefix"),
          proton: text("proton"),
          env: text("env"),
          favorite: item.favorite === true,
          lastPlayed: typeof item.lastPlayed === "number" ? item.lastPlayed : 0,
          playCount: typeof item.playCount === "number" ? item.playCount : 0,
        };
      }
      this.meta = result;
    } catch {
      this.meta = {};
    }
  }

  private saveMeta(): void {
    try {
      localStorage.setItem(STORE_META, JSON.stringify(this.meta));
    } catch {
      // Local storage is optional.
    }
  }

  private metaKey(game: GameEntry): string {
    return game.exePath !== "" ? game.exePath : game.id;
  }

  /** Metadata merged with defaults; never returns the shared EMPTY_META object. */
  private metaFor(game: GameEntry): GameMeta {
    return { ...EMPTY_META, ...(this.meta[this.metaKey(game)] ?? {}) };
  }

  /**
   * PortProton's CLI reads prefix and Wine from the game's `.ppdb`, not from
   * the environment (`start.sh` unsets PW_PREFIX_NAME/PW_WINE_USE), so a
   * freshly downloaded .exe otherwise launches against an empty prefix.
   * Write those two values through PortProton's own editor before launching.
   */
  private async prepareLaunchDb(path: string, meta: GameMeta): Promise<void> {
    if (!this.ready) return;
    const prefix = meta.prefix.trim() || "DEFAULT";
    const ppdb = `${path}.ppdb`;
    // A normal launch already has DEFAULT in the .ppdb.  Reading it first
    // avoids spawning the whole PortProton CLI (and a possible yad call)
    // before every double-click.
    if (meta.proton.trim() === "") {
      const check = await this.runRaw([
        "sh",
        "-c",
        `[ -f ${shq(ppdb)} ] && grep -Eq '^export PW_PREFIX_NAME=\"?[^\"[:space:]]+' ${shq(ppdb)} && echo __DB_READY__`,
      ]);
      if (check.includes("__DB_READY__")) return;
    }
    const assignments = [`PW_PREFIX_NAME=${prefix}`];
    if (meta.proton.trim() !== "") assignments.push(`PW_WINE_USE=${meta.proton.trim()}`);
    // A .ppdb is a sourced shell file.  Seed the prefix ourselves first so a
    // fresh .exe launches even if the CLI's database editor times out or
    // opens a GUI.  The CLI below still fills in the remaining fields.
    const prefixLine = `export PW_PREFIX_NAME="${prefix}"`;
    const protonLine = meta.proton.trim() === ""
      ? ""
      : `export PW_WINE_USE="${meta.proton.trim()}"`;
    const seed = [
      `f=${shq(ppdb)}`,
      `if [ ! -f "$f" ]; then printf '%s\\n' ${shq(prefixLine)} > "$f"; fi`,
      `if ! grep -Eq '^export PW_PREFIX_NAME=\"?[^\"[:space:]]+' "$f"; then printf '%s\\n' ${shq(prefixLine)} >> "$f"; fi`,
      protonLine === "" ? "" : `grep -Fq ${shq(protonLine)} "$f" || printf '%s\\n' ${shq(protonLine)} >> "$f"`,
    ].filter(Boolean).join("; ");
    await this.runRaw(["sh", "-c", seed]);
    const command = `portproton cli --edit-db ${shq(path)} ${assignments.map(shq).join(" ")}`;
    // The CLI can wait for yad or a slow first-run update.  The launch must
    // not hang before it even starts, so cap the database edit.
    await this.runRaw([
      "sh",
      "-c",
      `if command -v timeout >/dev/null 2>&1; then timeout 8 ${command}; else ${command}; fi`,
    ]);
  }

  private displayName(game: GameEntry): string {
    const title = this.metaFor(game).title.trim();
    return title !== "" ? title : game.name;
  }

  private artUrl(value: string): string {
    const trimmed = value.trim();
    if (trimmed === "") return "";
    if (/^(https?:|data:|file:)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith("/")) return urlForPath(trimmed);
    return "";
  }

  private initials(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const letters = words.slice(0, 2).map((word) => word[0] ?? "");
    return (letters.join("") || name.slice(0, 2)).toUpperCase();
  }

  private artHue(game: GameEntry): number {
    let hash = 0;
    for (const char of this.displayName(game)) hash = (hash * 31 + char.codePointAt(0)!) % 360;
    return hash;
  }

  private lastPlayedText(meta: GameMeta): string {
    if (meta.lastPlayed <= 0) return this.tr("neverPlayed");
    try {
      return new Date(meta.lastPlayed).toLocaleString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return new Date(meta.lastPlayed).toLocaleDateString();
    }
  }

  private updateTabs(): void {
    for (const button of this.tabsBar.querySelectorAll<HTMLElement>(".pp-tab")) {
      const active = button.dataset.tab === this.tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", String(active));
    }
  }

  private updateHeaderStatus(): void {
    const state = this.ready
      ? "ok"
      : this.binaryPresent
        ? "warn"
        : "bad";
    this.statusPill.className = `pp-pill ${state}`;
    this.statusPill.textContent = !this.envChecked
      ? this.tr("statusChecking")
      : this.ready
        ? this.tr("statusReady")
        : this.binaryPresent
          ? this.tr("statusUninitialized")
          : this.tr("statusMissing");
    this.statusPill.title = this.ppRoot;
  }

  private async checkEnvironment(): Promise<void> {
    this.home = (await this.runRaw(["sh", "-c", 'printf %s "$HOME"'])).trim();
    let flags = new Map<string, string>();
    if (this.home !== "") {
      const output = await this.runRaw([
        "sh",
        "-c",
        [
          "bin=no; command -v portproton >/dev/null 2>&1 && bin=yes",
          "data=no; [ -d \"$HOME/PortProton\" ] && data=yes",
          "dist=no; [ -d \"$HOME/PortProton/data/dist\" ] && dist=yes",
          "config=no; [ -f \"$HOME/.config/PortProton.conf\" ] && config=yes",
          "yad=no; command -v yad >/dev/null 2>&1 && yad=yes",
          "printf 'bin=%s\\ndata=%s\\ndist=%s\\nconfig=%s\\nyad=%s\\n' \"$bin\" \"$data\" \"$dist\" \"$config\" \"$yad\"",
        ].join("; "),
      ]);
      flags = parseAssignments(output);
    }
    this.binaryPresent = flags.get("bin") === "yes";
    this.dataPresent = flags.get("data") === "yes";
    this.configPresent = flags.get("config") === "yes";
    this.yadPresent = flags.get("yad") === "yes";
    this.ready = this.binaryPresent && this.dataPresent && this.yadPresent;
    this.envChecked = true;
  }

  private async recheckAndRefresh(): Promise<void> {
    await this.checkEnvironment();
    this.updateHeaderStatus();
    await this.activateTab(this.tab, true);
  }

  private async activateTab(tab: Tab, force = false): Promise<void> {
    if (this.tab !== tab) {
      this.tab = tab;
      this.updateTabs();
    }
    this.navToken += 1;
    const token = this.navToken;
    if (tab === "db") {
      this.renderDb();
      return;
    }
    this.renderLoading();
    try {
      if (tab === "logs") {
        await this.refreshLogs(token);
      } else if (tab === "games") {
        if (!this.ready) {
          this.renderFirstRun();
        } else {
          await this.refreshGames(token);
        }
      } else if (!this.ready) {
        this.renderNotReady();
      } else if (tab === "prefixes") {
        await this.refreshPrefixes(token);
      } else if (tab === "versions") {
        await this.refreshVersions(token);
      } else if (tab === "settings") {
        await this.refreshSettings(token);
      }
    } catch (error) {
      if (token !== this.navToken) return;
      this.renderError(error);
    }
  }

  private renderLoading(): void {
    replace(
      this.content,
      h(
        "div",
        { class: "pp-loading" },
        h("span", { class: "pp-spinner" }),
        h("span", { text: this.tr("loading") }),
      ),
    );
  }

  private renderDb(): void {
    if (this.dbApp === null) {
      this.dbApp = new IPlayDb({
        lang: this.options.lang,
        fetchJson: (url, init) => this.fetchJson(url, init),
        getTargets: () =>
          this.games
            .filter((game) => game.exePath !== "")
            .map((game) => ({ path: game.exePath, name: this.displayName(game) })),
        getDefaultTarget: () => this.selectedGamePath,
        applyConfig: (target, config, game) => this.applyDbConfig(target, config, game),
        notify: (message) => this.options.notify(message),
        openGame: (title) => this.openGameFromDb(title),
      });
    }
    replace(this.content, this.dbApp.element());
    this.dbApp.open();
  }

  private async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.startsWith("/static/db/protondb-index.json")) {
      const result = await this.shellApi.get<{ ok: boolean; data: T; error?: string }>(
        "/api/protondb/index",
        { timeoutSeconds: 60 },
      );
      if (!result.ok || result.value === null) {
        throw new Error(result.error || "DB index unavailable");
      }
      return result.value.data;
    }
    if (method === "POST") {
      let body: unknown = {};
      if (typeof init?.body === "string") {
        try {
          body = JSON.parse(init.body) as unknown;
        } catch {
          body = {};
        }
      }
      const result = await this.shellApi.post<T>(url, body, { timeoutSeconds: 180 });
      if (!result.ok || result.value === null) {
        throw new Error(result.error || "DB request failed");
      }
      return result.value;
    }
    const result = await this.shellApi.get<T>(url, { timeoutSeconds: 180 });
    if (!result.ok || result.value === null) {
      throw new Error(result.error || "DB request failed");
    }
    return result.value;
  }

  private async applyDbConfig(target: string, config: DbConfig, game: DbGame): Promise<boolean> {
    const env = config.env.filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line));
    const args = config.args.trim();
    const proton = config.proton.trim();
    if (target === "") {
      let ok = false;
      for (const line of env) {
        const index = line.indexOf("=");
        const key = line.slice(0, index);
        const value = line.slice(index + 1);
        if (!KEY_RE.test(key)) continue;
        const result = await this.exec(["portproton", "cli", "--set-user-conf", key, value]);
        if (result.code === 0) ok = true;
      }
      if (args !== "") {
        const result = await this.exec(["portproton", "cli", "--set-user-conf", "LAUNCH_PARAMETERS", args]);
        if (result.code === 0) ok = true;
      }
      if (proton !== "") {
        const result = await this.exec(["portproton", "cli", "--set-user-conf", "PW_WINE_USE", proton]);
        if (result.code === 0) ok = true;
      }
      if (ok) await this.refreshSettings().catch(() => undefined);
      return ok;
    }
    const targetGame = this.games.find((item) => item.exePath === target);
    if (targetGame === undefined) {
      this.options.notify(this.tr("pathMissing"));
      return false;
    }
    const meta = this.metaFor(targetGame);
    const lines = meta.env.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    for (const line of env) {
      if (!lines.includes(line)) lines.push(line);
    }
    this.meta[this.metaKey(targetGame)] = {
      ...meta,
      env: lines.join("\n"),
      launchArgs: args !== "" ? args : meta.launchArgs,
      proton: proton !== "" ? proton : meta.proton,
    };
    this.saveMeta();
    let ok = false;
    for (const line of env) {
      const index = line.indexOf("=");
      const key = line.slice(0, index);
      const value = line.slice(index + 1);
      if (!KEY_RE.test(key)) continue;
      const result = await this.exec(["portproton", "cli", "--edit-db", target, `${key}=${value}`]);
      if (result.code === 0) ok = true;
    }
    if (args !== "") {
      const result = await this.exec(["portproton", "cli", "--edit-db", target, `LAUNCH_PARAMETERS=${args}`]);
      if (result.code === 0) ok = true;
    }
    if (proton !== "") {
      const result = await this.exec(["portproton", "cli", "--edit-db", target, `PW_WINE_USE=${proton}`]);
      if (result.code === 0) ok = true;
    }
    if (ok) {
      void this.refreshGames().then(() => {
        if (this.tab === "games") this.renderGames();
      });
    }
    return ok;
  }

  private openGameFromDb(title: string): void {
    const needle = title.trim().toLowerCase();
    const game =
      this.games.find((item) => this.displayName(item).toLowerCase() === needle) ??
      this.games.find((item) => this.displayName(item).toLowerCase().includes(needle));
    if (game !== undefined) {
      this.tab = "games";
      this.updateTabs();
      this.renderGamePage(game);
      return;
    }
    this.gameFilter = title;
    this.tab = "games";
    this.updateTabs();
    void this.refreshGames().then(() => this.renderGames());
  }

  private renderError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    replace(
      this.content,
      h(
        "section",
        { class: "pp-empty pp-error" },
        icon("warning", 30),
        h("b", { text: this.tr("jobFailed") }),
        h("p", { text: message }),
        h(
          "button",
          {
            class: "pp-action",
            attrs: { type: "button" },
            on: { click: () => void this.activateTab(this.tab, true) },
          },
          icon("refresh", 14),
          this.tr("retry"),
        ),
      ),
    );
  }

  private emptyState(iconName: string, title: string, hint?: string): HTMLElement {
    return h(
      "section",
      { class: "pp-empty" },
      icon(iconName, 30),
      h("b", { text: title }),
      hint === undefined ? null : h("p", { text: hint }),
    );
  }

  private renderNotReady(): void {
    const actions = h(
      "div",
      { class: "pp-actions" },
      h(
        "button",
        {
          class: "pp-action pp-primary",
          attrs: { type: "button" },
          on: { click: () => void this.recheckAndRefresh() },
        },
        icon("refresh", 14),
        this.tr("checkAgain"),
      ),
      this.binaryPresent
        ? h(
            "button",
            {
              class: "pp-action",
              attrs: { type: "button" },
              on: { click: () => void this.bootstrap("initial") },
            },
            icon("download", 14),
            this.tr("firstRunBootstrap"),
          )
        : null,
    );
    replace(
      this.content,
      h(
        "section",
        { class: "pp-firstrun" },
        h("span", { class: "pp-firstrun-icon" }, icon("warning", 38)),
        h("h2", { text: this.tr("notReadyTitle") }),
        h("p", { text: this.tr("notReadyMessage") }),
        actions,
      ),
    );
  }

  private renderFirstRun(): void {
    const pathRow = (label: string, path: string, present: boolean) =>
      h(
        "div",
        { class: "pp-path-row" },
        h("span", { class: "pp-path-label", text: label }),
        h("code", { class: "pp-path-value", text: path, attrs: { dir: "ltr" } }),
        h(
          "span",
          { class: `pp-path-state ${present ? "ok" : "bad"}`, text: present ? this.tr("firstRunPresent") : this.tr("firstRunAbsent") },
        ),
      );

    const bootstrapButton = h(
      "button",
      {
        class: "pp-action pp-primary",
        attrs: { type: "button" },
        on: { click: () => void this.bootstrap("initial") },
      },
      icon("download", 14),
      this.tr("firstRunBootstrap"),
    ) as HTMLButtonElement;
    bootstrapButton.disabled = !this.binaryPresent;

    const installerButton = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: { click: () => void this.bootstrap("installer") },
      },
      icon("terminal", 14),
      this.tr("firstRunInstaller"),
    ) as HTMLButtonElement;
    installerButton.disabled = !this.binaryPresent;

    replace(
      this.content,
      h(
        "section",
        { class: "pp-firstrun" },
        h("span", { class: "pp-firstrun-icon" }, icon(this.binaryPresent ? "download" : "warning", 38)),
        h("h2", { text: this.tr("firstRunTitle") }),
        h("p", {
          text: this.binaryPresent
            ? this.tr("firstRunMissingData")
            : this.tr("firstRunMissingBinary"),
        }),
        this.binaryPresent
          ? null
          : h("p", { class: "pp-hint", text: this.tr("firstRunInstallHint") }),
        h(
          "div",
          { class: "pp-paths" },
          h("b", { text: this.tr("firstRunPaths") }),
          pathRow(this.tr("firstRunBinary"), "/usr/bin/portproton", this.binaryPresent),
          pathRow(
            this.tr("firstRunData"),
            this.ppRoot !== "" ? this.ppRoot : "~/PortProton",
            this.dataPresent,
          ),
          pathRow(
            this.tr("firstRunConfig"),
            this.home !== "" ? `${this.home}/.config/PortProton.conf` : "~/.config/PortProton.conf",
            this.configPresent,
          ),
        ),
        h(
          "div",
          { class: "pp-actions" },
          bootstrapButton,
          installerButton,
          h(
            "button",
            {
              class: "pp-action",
              attrs: { type: "button" },
              on: { click: () => void this.recheckAndRefresh() },
            },
            icon("refresh", 14),
            this.tr("firstRunCheck"),
          ),
        ),
      ),
    );
  }

  private async bootstrap(mode: "initial" | "installer"): Promise<void> {
    if (!this.binaryPresent) {
      this.options.notify(this.tr("binaryRequired"));
      return;
    }
    if (this.isJobActive("bootstrap") || this.isJobActive("installer")) return;
    const confirmed = await this.options.confirm({
      title: this.tr(mode === "initial" ? "firstRunBootstrapTitle" : "installerTitle"),
      message: this.tr(mode === "initial" ? "firstRunBootstrapMessage" : "installerMessage"),
      detail: this.tr("firstRunBootstrapDetail"),
      confirmText: this.tr(mode === "initial" ? "firstRunBootstrap" : "installerConfirm"),
      cancelText: this.tr("cancel"),
    });
    if (!confirmed) return;
    const script =
      mode === "initial"
        ? [
            `printf 'phase=bootstrap\\n' > "$STATUS"`,
            "if command -v timeout >/dev/null 2>&1; then",
            "  timeout 900 portproton --initial",
            "else",
            "  portproton --initial",
            "fi",
          ].join("\n")
        : ["printf 'phase=installer\\n' > \"$STATUS\"", "portproton"].join("\n");
    const job = await this.startJob({
      title: this.tr(mode === "initial" ? "bootstrapJob" : "installerJob"),
      kind: mode === "initial" ? "bootstrap" : "installer",
      script,
      onDone: (code) => {
        if (code === 0) {
          this.options.notify(
            this.tr(mode === "initial" ? "bootstrapDone" : "installerDone"),
          );
        } else {
          this.options.notify(
            this.tr(mode === "initial" ? "bootstrapFailed" : "installerFailed"),
          );
        }
        void this.recheckAndRefresh();
      },
    });
    if (job !== null) {
      this.options.notify(
        this.tr(mode === "initial" ? "bootstrapStarted" : "installerStarted"),
      );
    }
  }

  // ------------------------------------------------------------------
  // Games
  // ------------------------------------------------------------------

  private async refreshGames(token = this.navToken): Promise<void> {
    const [desktop, scanned] = await Promise.all([
      this.scanDesktopEntries(),
      this.scanGameFiles(),
    ]);
    const manual = this.manualGames.map((path, index) => this.manualEntry(path, index));
    this.games = this.mergeGames(scanned, manual, desktop);
    if (token !== this.navToken || this.tab !== "games") return;
    this.renderGames();
  }

  private manualEntry(path: string, index: number): GameEntry {
    return {
      id: `manual:${index}:${path}`,
      name: stripExtension(baseName(path)),
      exePath: path,
      desktopPath: "",
      desktopExec: "",
      folder: dirName(path),
      iconHint: "",
      size: 0,
      source: "manual",
    };
  }

  private mergeGames(
    scanned: GameEntry[],
    manual: GameEntry[],
    desktop: GameEntry[],
  ): GameEntry[] {
    const merged = new Map<string, GameEntry>();
    const manualPaths = new Set(
      manual.map((game) => game.exePath.toLowerCase()).filter((path) => path !== ""),
    );
    for (const game of scanned) {
      const key = game.exePath.toLowerCase();
      if (key !== "" && (this.hidden.includes(key) || manualPaths.has(key))) continue;
      merged.set(game.id, game);
    }
    for (const game of manual) merged.set(game.id, game);
    for (const game of desktop) {
      const key = game.exePath.toLowerCase();
      if (key !== "") {
        for (const [id, entry] of merged) {
          if (entry.exePath.toLowerCase() === key) merged.delete(id);
        }
      }
      merged.set(game.id, game);
    }
    return [...merged.values()].sort((left, right) =>
      left.name.localeCompare(right.name, this.options.lang),
    );
  }

  private async scanDesktopEntries(): Promise<GameEntry[]> {
    if (this.home === "") return [];
    const script = [
      `for f in ${shq(`${this.home}/PortProton`)}/*.desktop ${shq(`${this.home}/.local/share/applications`)}/*.desktop; do`,
      '  [ -f "$f" ] || continue',
      "  name=$(sed -n 's/^Name=//p' \"$f\" | head -n 1)",
      "  name_ru=$(sed -n 's/^Name\\[ru\\]=//p' \"$f\" | head -n 1)",
      "  name_en=$(sed -n 's/^Name\\[en\\]=//p' \"$f\" | head -n 1)",
      "  exec_line=$(sed -n 's/^Exec=//p' \"$f\" | head -n 1)",
      "  workdir=$(sed -n 's/^Path=//p' \"$f\" | head -n 1)",
      "  icon=$(sed -n 's/^Icon=//p' \"$f\" | head -n 1)",
      `  payload=$(printf '%s\\n%s\\n%s\\n%s\\n%s\\n%s\\n%s' "$f" "$name" "$name_ru" "$name_en" "$exec_line" "$workdir" "$icon")`,
      "  printf '%s' \"$payload\" | base64 | tr -d '\\n'",
      "  printf '\\n'",
      "done",
    ].join("\n");
    const output = await this.runRaw(["sh", "-c", script]);
    const games: GameEntry[] = [];
    for (const line of output.split(/\r?\n/)) {
      const encoded = line.trim();
      if (encoded === "") continue;
      let decoded = "";
      try {
        decoded = decodeBase64Utf8(encoded);
      } catch {
        continue;
      }
      const parts = decoded.split("\n");
      const file = parts[0] ?? "";
      if (file === "") continue;
      const name = parts[1] ?? "";
      const nameRu = parts[2] ?? "";
      const nameEn = parts[3] ?? "";
      const execLine = parts[4] ?? "";
      const workdir = parts[5] ?? "";
      const iconLine = parts[6] ?? "";
      const fromPortProton = file.startsWith(`${this.ppRoot}/`);
      const launch = extractExecutable(execLine, workdir, this.home);
      const lowerExec = execLine.toLowerCase();
      const looksLikeGame =
        fromPortProton ||
        lowerExec.includes("portproton") ||
        (launch !== "" && (lowerExec.includes("wine") || lowerExec.includes("proton")));
      if (!looksLikeGame) continue;
      const localized =
        this.options.lang === "ru"
          ? nameRu !== "" ? nameRu : name
          : nameEn !== "" ? nameEn : name;
      const displayName =
        localized !== ""
          ? localized
          : stripExtension(baseName(file).replace(/\.desktop$/i, ""));
      games.push({
        id: `desktop:${file}`,
        name: displayName,
        exePath: launch,
        desktopPath: file,
        desktopExec: execLine,
        folder: workdir !== "" ? workdir : launch !== "" ? dirName(launch) : dirName(file),
        iconHint: iconLine,
        size: 0,
        source: "desktop",
      });
    }
    return games;
  }

  private async scanGameFiles(): Promise<GameEntry[]> {
    if (this.home === "") return [];
    const bases: { path: string; depth: number; prunes: string[] }[] = [
      { path: `${this.home}/Games`, depth: 3, prunes: [] },
      {
        path: this.ppRoot,
        depth: 3,
        prunes: [
          `${this.ppRoot}/data/dist`,
          `${this.ppRoot}/data/prefixes`,
          `${this.ppRoot}/data/scripts`,
          `${this.ppRoot}/data/tmp`,
          `${this.ppRoot}/dist`,
          `${this.ppRoot}/prefixes`,
        ],
      },
      { path: `${this.home}/Downloads`, depth: 2, prunes: [] },
    ];
    const seen = new Set<string>();
    for (const folder of this.folders) {
      if (!folder.startsWith("/") || seen.has(folder)) continue;
      seen.add(folder);
      bases.push({ path: folder, depth: 3, prunes: [] });
    }
    const commands: string[] = [];
    for (const base of bases) {
      if (!base.path.startsWith("/")) continue;
      let command = `find ${shq(base.path)} -maxdepth ${base.depth}`;
      if (base.prunes.length > 0) {
        command += ` \\( ${base.prunes.map((path) => `-path ${shq(path)}`).join(" -o ")} \\) -prune -o`;
      }
      command +=
        " -type f \\( -iname '*.exe' -o -iname '*.msi' -o -iname '*.lnk' -o -iname '*.bat' \\)";
      command +=
        " -exec sh -c 'for f do s=$(stat -c %s \"$f\" 2>/dev/null || printf 0); printf \"%s \" \"$s\"; printf \"%s\" \"$f\" | base64 | tr -d \"\\n\"; printf \"\\n\"; done' sh {} +";
      command += " 2>/dev/null";
      commands.push(command);
    }
    const output = await this.runRaw(["sh", "-c", commands.join("\n")]);
    const games: GameEntry[] = [];
    const paths = new Set<string>();
    for (const line of output.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed === "") continue;
      const space = trimmed.indexOf(" ");
      if (space <= 0) continue;
      const size = Number.parseInt(trimmed.slice(0, space), 10);
      let path = "";
      try {
        path = decodeBase64Utf8(trimmed.slice(space + 1));
      } catch {
        continue;
      }
      if (!path.startsWith("/")) continue;
      const key = path.toLowerCase();
      if (paths.has(key) || this.hidden.includes(key)) continue;
      paths.add(key);
      games.push({
        id: `scan:${path}`,
        name: stripExtension(baseName(path)),
        exePath: path,
        desktopPath: "",
        desktopExec: "",
        folder: dirName(path),
        iconHint: "",
        size: Number.isFinite(size) ? size : 0,
        source: "scan",
      });
      if (games.length >= 700) break;
    }
    return games;
  }

  private renderGames(): void {
    const search = h("input", {
      class: "pp-input pp-search",
      attrs: {
        type: "search",
        placeholder: this.tr("searchGames"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    search.value = this.gameFilter;
    search.addEventListener("input", () => {
      this.gameFilter = search.value;
      this.fillGameList();
    });

    const gameInput = h("input", {
      class: "pp-input",
      attrs: {
        type: "text",
        placeholder: this.tr("addGamePlaceholder"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const addGameForm = h(
      "form",
      {
        class: "pp-add-row",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.addManualGame(gameInput);
          },
        },
      },
      gameInput,
      h(
        "button",
        { class: "pp-action pp-primary", attrs: { type: "submit" } },
        icon("plus", 14),
        this.tr("addGame"),
      ),
    );

    const folderInput = h("input", {
      class: "pp-input",
      attrs: {
        type: "text",
        placeholder: this.tr("addFolderPlaceholder"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const addFolderForm = h(
      "form",
      {
        class: "pp-add-row",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.addFolder(folderInput);
          },
        },
      },
      folderInput,
      h(
        "button",
        { class: "pp-action", attrs: { type: "submit" } },
        icon("folder", 14),
        this.tr("addFolder"),
      ),
    );

    const toolbar = h(
      "div",
      { class: "pp-toolbar" },
      search,
      h("span", { class: "pp-toolbar-spacer" }),
      h(
        "button",
        {
          class: "pp-icon-button",
          attrs: {
            type: "button",
            title: this.tr("refresh"),
            "aria-label": this.tr("refresh"),
          },
          on: { click: () => void this.refreshGames() },
        },
        icon("refresh", 16),
      ),
    );

    const folderRow =
      this.folders.length === 0
        ? null
        : h(
            "div",
            { class: "pp-chips" },
            h("span", { class: "pp-chips-label", text: this.tr("foldersLabel") }),
            ...this.folders.map((folder, index) =>
              h(
                "span",
                { class: "pp-chip", attrs: { title: folder } },
                icon("folder", 12),
                h("span", { class: "pp-chip-text", text: folder }),
                h(
                  "button",
                  {
                    class: "pp-chip-close",
                    attrs: {
                      type: "button",
                      title: this.tr("delete"),
                      "aria-label": this.tr("delete"),
                    },
                    on: {
                      click: () => {
                        this.folders.splice(index, 1);
                        this.saveStoredLists();
                        this.options.notify(this.tr("removedFolder"));
                        void this.refreshGames();
                      },
                    },
                  },
                  icon("close", 11),
                ),
              ),
            ),
          );

    const hiddenRow =
      this.hidden.length === 0
        ? null
        : h(
            "div",
            { class: "pp-inline-note" },
            h("span", { text: this.tr("hiddenCount", { count: this.hidden.length }) }),
            h(
              "button",
              {
                class: "pp-link-button",
                attrs: { type: "button" },
                on: {
                  click: () => {
                    this.hidden = [];
                    this.saveStoredLists();
                    void this.refreshGames();
                  },
                },
              },
              icon("refresh", 12),
              this.tr("resetHidden"),
            ),
          );

    this.gamesCountEl = h("span", { class: "pp-count" });
    this.gameHeroEl = h("div", { class: "istart-hero-host" });
    this.gameListEl = h("div", { class: "istart-grid" });
    const filters = h(
      "div",
      { class: "istart-filters" },
      this.filterChip("all", this.tr("filterAll")),
      this.filterChip("favorites", this.tr("filterFavorites")),
      this.filterChip("recent", this.tr("filterRecent")),
    );
    const addDetails = h(
      "details",
      { class: "istart-add" },
      h("summary", { text: this.tr("addPanel") }),
      addGameForm,
      addFolderForm,
      folderRow,
      hiddenRow,
    );
    toolbar.append(
      h(
        "button",
        {
          class: "pp-action pp-primary",
          attrs: { type: "button" },
          on: {
            click: () => {
              (addDetails as HTMLDetailsElement).open = true;
              gameInput.focus();
            },
          },
        },
        icon("plus", 14),
        this.tr("add"),
      ),
    );

    const body = h(
      "div",
      { class: "istart-library" },
      toolbar,
      this.gameHeroEl,
      h(
        "div",
        { class: "istart-list-head" },
        this.gamesCountEl,
        filters,
      ),
      this.gameListEl,
      addDetails,
    );
    replace(this.content, body);
    this.fillGameList();
  }

  private fillGameList(): void {
    const list = this.gameListEl;
    if (list === null) return;
    const games = this.filteredGames();
    if (this.gamesCountEl !== null) {
      this.gamesCountEl.textContent = this.tr("gamesCount", { count: games.length });
    }
    if (this.gameHeroEl !== null) {
      const featured =
        games.find((game) => this.metaFor(game).favorite) ??
        games.find((game) => this.metaFor(game).lastPlayed > 0) ??
        games[0];
      replace(this.gameHeroEl, featured !== undefined ? this.renderLibraryHero(featured) : null);
    }
    if (games.length === 0) {
      replace(
        list,
        this.emptyState("play", this.tr("emptyGames"), this.tr("emptyGamesHint")),
      );
      return;
    }
    replace(list, ...games.map((game) => this.renderGameCard(game)));
  }

  private filteredGames(): GameEntry[] {
    let games = this.games;
    if (this.gameFilterMode === "favorites") {
      games = games.filter((game) => this.metaFor(game).favorite);
    } else if (this.gameFilterMode === "recent") {
      games = games
        .filter((game) => this.metaFor(game).lastPlayed > 0)
        .sort((first, second) => this.metaFor(second).lastPlayed - this.metaFor(first).lastPlayed)
        .slice(0, 24);
    }
    const query = this.gameFilter.trim().toLowerCase();
    if (query !== "") {
      games = games.filter(
        (game) =>
          this.displayName(game).toLowerCase().includes(query) ||
          game.name.toLowerCase().includes(query) ||
          game.exePath.toLowerCase().includes(query) ||
          game.desktopPath.toLowerCase().includes(query),
      );
    }
    return games;
  }

  private filterChip(mode: "all" | "favorites" | "recent", label: string): HTMLElement {
    return h("button", {
      class: `istart-filter ${this.gameFilterMode === mode ? "active" : ""}`,
      text: label,
      dataset: { mode },
      attrs: { type: "button" },
      on: {
        click: () => {
          this.gameFilterMode = mode;
          for (const chip of this.root.querySelectorAll<HTMLElement>(".istart-filter")) {
            chip.classList.toggle("active", chip.dataset.mode === mode);
          }
          this.fillGameList();
        },
      },
    });
  }

  private renderLibraryHero(game: GameEntry): HTMLElement {
    const meta = this.metaFor(game);
    const art = this.artUrl(meta.hero || meta.cover);
    const style = art !== ""
      ? `background-image: linear-gradient(90deg, rgba(6,10,18,.92) 0%, rgba(6,10,18,.55) 48%, rgba(6,10,18,.15) 100%), url("${art.replace(/"/g, "%22")}");`
      : "";
    return h(
      "section",
      {
        class: `istart-hero ${art === "" ? "fallback" : ""}`,
        style: art === "" ? `--hue: ${this.artHue(game)}` : style,
      },
      h(
        "div",
        { class: "istart-hero-body" },
        h(
          "div",
          { class: "istart-hero-kicker" },
          h("span", { class: "pp-badge pp-badge-accent", text: meta.favorite ? this.tr("favoriteBadge") : this.tr("featuredBadge") }),
          meta.genre !== "" ? h("span", { class: "pp-badge", text: meta.genre }) : null,
        ),
        h("h1", { text: this.displayName(game) }),
        h("p", {
          text: meta.description !== "" ? meta.description : this.tr("heroHint"),
        }),
        h(
          "div",
          { class: "istart-hero-meta" },
          meta.developer !== "" ? h("span", { text: meta.developer }) : null,
          meta.releaseDate !== "" ? h("span", { text: meta.releaseDate }) : null,
          h("span", { text: `${this.tr("lastPlayed")}: ${this.lastPlayedText(meta)}` }),
        ),
        h(
          "div",
          { class: "istart-hero-actions" },
          h(
            "button",
            {
              class: "pp-action pp-primary",
              attrs: { type: "button", disabled: game.exePath === "" },
              on: { click: () => void this.launchGame(game) },
            },
            icon("play", 14),
            this.tr("launch"),
          ),
          h(
            "button",
            {
              class: "pp-action",
              attrs: { type: "button" },
              on: { click: () => this.renderGamePage(game) },
            },
            icon("info", 14),
            this.tr("gamePage"),
          ),
        ),
      ),
    );
  }

  private renderGameCard(game: GameEntry): HTMLElement {
    const meta = this.metaFor(game);
    const art = this.artUrl(meta.cover || meta.hero);
    const sourceLabel =
      game.source === "desktop"
        ? this.tr("sourceDesktop")
        : game.source === "manual"
          ? this.tr("sourceManual")
          : this.tr("sourceScan");
    const cover =
      art !== ""
        ? h("img", { class: "istart-cover-image", attrs: { src: art, alt: "", draggable: "false" } })
        : h(
            "div",
            { class: "istart-cover-fallback", style: `--hue: ${this.artHue(game)}` },
            h("b", { text: this.initials(this.displayName(game)) }),
          );
    return h(
      "article",
      {
        class: "istart-card",
        attrs: { tabindex: "0", role: "button", "aria-label": this.displayName(game) },
        on: {
          click: () => this.renderGamePage(game),
          keydown: (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              this.renderGamePage(game);
            }
          },
        },
      },
      h(
        "div",
        { class: "istart-cover" },
        cover,
        meta.favorite
          ? h("span", { class: "istart-favorite", attrs: { title: this.tr("favoriteBadge") } }, icon("check", 12))
          : null,
        h(
          "button",
          {
            class: "istart-card-play",
            attrs: { type: "button", title: this.tr("launch"), "aria-label": this.tr("launch"), disabled: game.exePath === "" },
            on: {
              click: (event) => {
                event.stopPropagation();
                void this.launchGame(game);
              },
            },
          },
          icon("play", 18),
        ),
      ),
      h(
        "div",
        { class: "istart-card-body" },
        h("b", { text: this.displayName(game), attrs: { title: game.exePath || game.name } }),
        h("span", {
          text: meta.genre !== "" ? meta.genre : sourceLabel,
        }),
        h("span", {
          class: "istart-card-meta",
          text: `${this.tr("lastPlayed")}: ${this.lastPlayedText(meta)}`,
        }),
      ),
    );
  }

  private renderGamePage(game: GameEntry): void {
    this.selectedGamePath = game.exePath;
    this.dbApp?.setTarget(game.exePath);
    if (this.tab !== "games") {
      this.tab = "games";
      this.updateTabs();
    }
    const meta = this.metaFor(game);
    const art = this.artUrl(meta.hero || meta.cover);
    const textInput = (value: string, placeholder = ""): HTMLInputElement =>
      h("input", {
        class: "pp-input istart-input",
        attrs: { type: "text", value, placeholder, spellcheck: "false" },
      }) as HTMLInputElement;
    const area = (value: string, rows = 5): HTMLTextAreaElement =>
      h("textarea", {
        class: "pp-input istart-area",
        attrs: { rows: String(rows), spellcheck: "false" },
      }, value) as HTMLTextAreaElement;
    const field = (label: string, control: HTMLElement, hint = ""): HTMLElement =>
      h(
        "label",
        { class: "istart-field" },
        h("span", { class: "istart-field-label", text: label }),
        control,
        hint !== "" ? h("span", { class: "istart-field-hint", text: hint }) : null,
      );

    const titleInput = textInput(meta.title, game.name);
    const description = area(meta.description);
    const developer = textInput(meta.developer);
    const publisher = textInput(meta.publisher);
    const genre = textInput(meta.genre);
    const releaseDate = textInput(meta.releaseDate, "2024-01-01");
    const cover = textInput(meta.cover, this.tr("coverPlaceholder"));
    const hero = textInput(meta.hero, this.tr("coverPlaceholder"));
    const launchArgs = textInput(meta.launchArgs, "-windowed");
    const workDir = textInput(meta.workDir, dirName(game.exePath));
    const prefix = textInput(meta.prefix, this.tr("prefixPlaceholder"));
    const proton = textInput(meta.proton, this.tr("protonPlaceholder"));
    const env = area(meta.env, 3);
    const favorite = h("input", { attrs: { type: "checkbox" } }) as HTMLInputElement;
    favorite.checked = meta.favorite;

    const save = (): void => {
      if (CONTROL_RE.test(titleInput.value) || CONTROL_RE.test(launchArgs.value) || CONTROL_RE.test(env.value)) {
        this.options.notify(this.tr("invalidPath"));
        return;
      }
      const next: GameMeta = {
        ...meta,
        title: titleInput.value.trim(),
        description: description.value.trim(),
        developer: developer.value.trim(),
        publisher: publisher.value.trim(),
        genre: genre.value.trim(),
        releaseDate: releaseDate.value.trim(),
        cover: cover.value.trim(),
        hero: hero.value.trim(),
        launchArgs: launchArgs.value.trim(),
        workDir: workDir.value.trim(),
        prefix: prefix.value.trim(),
        proton: proton.value.trim(),
        env: env.value.trim(),
        favorite: favorite.checked,
      };
      this.meta[this.metaKey(game)] = next;
      this.saveMeta();
      this.options.notify(this.tr("metaSaved"));
      void this.refreshGames().then(() => {
        const updated = this.games.find((item) => item.exePath === game.exePath || item.id === game.id);
        if (updated !== undefined) this.renderGamePage(updated);
      });
    };

    const back = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: { click: () => this.renderGames() },
      },
      icon("chevronLeft", 14),
      this.tr("backToLibrary"),
    );
    const play = h(
      "button",
      {
        class: "pp-action pp-primary",
        attrs: { type: "button", disabled: game.exePath === "" },
        on: {
          click: () => {
            void this.launchGame(game).then(() => this.renderGamePage(game));
          },
        },
      },
      icon("play", 14),
      this.tr("launch"),
    );
    const saveButton = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: { click: save },
      },
      icon("check", 14),
      this.tr("save"),
    );
    const dbButton = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: {
          click: () => {
            this.tab = "db";
            this.updateTabs();
            this.renderDb();
            this.dbApp?.selectByTitle(this.displayName(game));
          },
        },
      },
      icon("database", 14),
      this.tr("dbOpen"),
    );
    const coverPreview =
      art !== ""
        ? h("div", { class: "istart-page-cover has-art", style: `background-image: url("${art.replace(/"/g, "%22")}")` })
        : h(
            "div",
            { class: "istart-page-cover", style: `--hue: ${this.artHue(game)}` },
            h("b", { text: this.initials(this.displayName(game)) }),
          );

    const body = h(
      "div",
      { class: "istart-page" },
      h(
        "div",
        { class: "istart-page-bar" },
        back,
        h("span", { class: "istart-page-spacer" }),
        play,
        dbButton,
        saveButton,
      ),
      h(
        "div",
        { class: "istart-page-head" },
        coverPreview,
        h(
          "div",
          { class: "istart-page-copy" },
          h("span", { class: "pp-badge pp-badge-accent", text: this.tr("gamePage") }),
          h("h1", { text: this.displayName(game) }),
          h("p", { text: meta.description !== "" ? meta.description : this.tr("heroHint") }),
          h(
            "div",
            { class: "istart-page-stats" },
            h("span", { text: `${this.tr("source")}: ${
              game.source === "desktop" ? this.tr("sourceDesktop") : game.source === "manual" ? this.tr("sourceManual") : this.tr("sourceScan")
            }` }),
            h("span", { text: `${this.tr("lastPlayed")}: ${this.lastPlayedText(meta)}` }),
            h("span", { text: `${this.tr("playCount")}: ${meta.playCount}` }),
            game.size > 0 ? h("span", { text: formatBytes(game.size) }) : null,
          ),
        ),
      ),
      h(
        "div",
        { class: "istart-sections" },
        h(
          "section",
          { class: "istart-section" },
          h("h2", { text: this.tr("sectionMain") }),
          field(this.tr("fieldTitle"), titleInput),
          field(this.tr("fieldGenre"), genre),
          field(this.tr("fieldDeveloper"), developer),
          field(this.tr("fieldPublisher"), publisher),
          field(this.tr("fieldRelease"), releaseDate),
          field(this.tr("fieldDescription"), description),
          h(
            "label",
            { class: "istart-check" },
            favorite,
            h("span", { text: this.tr("favoriteBadge") }),
          ),
        ),
        h(
          "section",
          { class: "istart-section" },
          h("h2", { text: this.tr("sectionLaunch") }),
          field(this.tr("fieldExe"), h("div", { class: "istart-readonly", text: game.exePath || "—" })),
          field(this.tr("fieldArgs"), launchArgs, this.tr("argsHint")),
          field(this.tr("fieldWorkDir"), workDir),
          field(this.tr("fieldPrefix"), prefix, this.tr("prefixHint")),
          field(this.tr("fieldProton"), proton, this.tr("protonHint")),
          field(this.tr("fieldEnv"), env, this.tr("envHint")),
        ),
        h(
          "section",
          { class: "istart-section" },
          h("h2", { text: this.tr("sectionArt") }),
          field(this.tr("fieldCover"), cover),
          field(this.tr("fieldHero"), hero),
          h(
            "div",
            { class: "istart-page-actions" },
            h(
              "button",
              {
                class: "pp-action",
                attrs: { type: "button", disabled: game.exePath === "" },
                on: { click: () => this.openFolder(game.folder !== "" ? game.folder : dirName(game.exePath)) },
              },
              icon("folder", 14),
              this.tr("openFolder"),
            ),
            h(
              "button",
              {
                class: "pp-action pp-danger",
                attrs: { type: "button" },
                on: { click: () => void this.removeGame(game) },
              },
              icon("trash", 14),
              this.tr("removeShortcut"),
            ),
          ),
        ),
      ),
    );
    replace(this.content, body);
  }

  private async addManualGame(input: HTMLInputElement): Promise<void> {
    const path = input.value.trim();
    if (!path.startsWith("/") || CONTROL_RE.test(path)) {
      this.options.notify(this.tr("invalidPath"));
      return;
    }
    if (!GAME_EXT.test(path)) {
      this.options.notify(this.tr("gamePathHint"));
      return;
    }
    if (!(await this.exists(path))) {
      this.options.notify(this.tr("fileMissing"));
      return;
    }
    if (!this.manualGames.includes(path)) {
      this.manualGames.push(path);
      this.saveStoredLists();
    }
    input.value = "";
    this.options.notify(this.tr("addedGame"));
    await this.refreshGames();
    const added = this.games.find((game) => game.exePath === path);
    if (added !== undefined) this.renderGamePage(added);
  }

  /** Open a game from a double-clicked .exe, registering it first. */
  async openExternal(path: string): Promise<void> {
    if (!path.startsWith("/") || CONTROL_RE.test(path) || !GAME_EXT.test(path)) {
      this.options.notify(this.tr("invalidPath"));
      return;
    }
    if (!(await this.exists(path))) {
      this.options.notify(this.tr("fileMissing"));
      return;
    }
    if (!this.envChecked) await this.checkEnvironment();
    if (!this.ready) {
      this.options.notify(this.tr("notReadyTitle"));
      return;
    }
    if (!this.manualGames.includes(path)) {
      this.manualGames.push(path);
      this.saveStoredLists();
    }
    await this.refreshGames();
    const game = this.games.find((item) => item.exePath === path);
    if (game === undefined) {
      this.options.notify(this.tr("scanFailed"));
      return;
    }
    this.renderGamePage(game);
    await this.launchGame(game);
  }

  /** Launch a double-clicked .exe with saved/default settings, without UI. */
  async launchExternalSilent(path: string): Promise<boolean> {
    if (!path.startsWith("/") || CONTROL_RE.test(path) || !GAME_EXT.test(path)) return false;
    this.loadStoredLists();
    this.loadMeta();
    if (!this.envChecked) await this.checkEnvironment();
    if (!this.ready) {
      // Let the caller open IPlay's setup/error UI instead of backgrounding a
      // CLI that cannot start without its data directory.
      return false;
    }
    const game =
      this.games.find((item) => item.exePath === path) ?? this.manualEntry(path, 0);
    const meta = this.metaFor(game);
    if (CONTROL_RE.test(meta.launchArgs)) return false;
    const env: string[] = [];
    env.push(`PW_PREFIX_NAME=${shq(meta.prefix.trim() || "DEFAULT")}`);
    if (meta.proton.trim() !== "") env.push(`PW_WINE_USE=${shq(meta.proton.trim())}`);
    for (const line of meta.env.split("\n")) {
      const index = line.indexOf("=");
      if (index <= 0) continue;
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1);
      if (!KEY_RE.test(key)) continue;
      env.push(`${key}=${shq(value)}`);
    }
    const workDir = meta.workDir.trim() || game.folder || dirName(path);
    const args = meta.launchArgs.trim();
    await this.prepareLaunchDb(path, meta);
    const command = `${env.length > 0 ? `${env.join(" ")} ` : ""}portproton cli --launch ${shq(path)}${args !== "" ? ` ${args}` : ""}`;
    const stateDir = `${this.home}/.local/state/infinityos`;
    const log = `${stateDir}/portproton-launch.log`;
    const script =
      `${workDir !== "" ? `cd ${shq(workDir)} 2>/dev/null; ` : ""}` +
      `mkdir -p ${shq(stateDir)} 2>/dev/null; ` +
      `printf '\\n=== %s %s ===\\n' "$(date '+%Y-%m-%d %H:%M:%S')" ${shq(path)} >>${shq(log)} 2>/dev/null; ` +
      `${command} >>${shq(log)} 2>&1`;
    // A detached launch must not be parented by a short-lived `run`: the
    // compositor may reap the shell's child when the wrapper exits, which
    // made a double-clicked .exe silently disappear.  `launch` leaves the
    // Proton process running on its own.  The `run` path stays for tests and
    // older hosts that only implement commands.
    if (this.options.launch !== undefined) {
      try {
        this.options.launch(["sh", "-c", script]);
      } catch {
        return false;
      }
    } else {
      const out = await this.runRaw([
        "sh", "-c",
        `command -v portproton >/dev/null 2>&1 || exit 127; (${script}) & echo __IPLAY_OK__`,
      ]);
      if (!out.includes("__IPLAY_OK__")) return false;
    }
    // `launch` is fire-and-forget.  Give PortProton a moment, then inspect
    // its own log for a startup failure (missing yad, missing data, a bad
    // path) so the caller can open IPlay instead of silently doing nothing.
    const probe = await this.runRaw([
      "sh",
      "-c",
      `sleep 2; tail -n 200 ${shq(log)} 2>/dev/null | awk 'BEGIN { buf = "" } /^=== / { buf = ""; next } { buf = buf $0 "\\n" } END { printf "%s", buf }'`,
    ]);
    if (/(You will need to install|command not found|No such file or directory|Do not run the script)/i.test(probe)) {
      return false;
    }
    if (!this.manualGames.includes(path)) {
      this.manualGames.push(path);
      this.saveStoredLists();
    }
    this.meta[this.metaKey(game)] = {
      ...meta,
      lastPlayed: Date.now(),
      playCount: meta.playCount + 1,
    };
    this.saveMeta();
    return true;
  }

  private async addFolder(input: HTMLInputElement): Promise<void> {
    const path = input.value.trim();
    if (!path.startsWith("/") || CONTROL_RE.test(path)) {
      this.options.notify(this.tr("invalidFolder"));
      return;
    }
    if (path.replace(/\/+$/, "") === "") {
      this.options.notify(this.tr("invalidFolder"));
      return;
    }
    if (!(await this.isDirectory(path))) {
      this.options.notify(this.tr("folderMissing"));
      return;
    }
    if (!this.folders.includes(path)) {
      this.folders.push(path);
      this.saveStoredLists();
    }
    input.value = "";
    this.options.notify(this.tr("addedFolder"));
    await this.refreshGames();
  }

  private async launchGame(game: GameEntry): Promise<void> {
    if (!this.ready) {
      this.options.notify(this.tr("notReadyTitle"));
      return;
    }
    if (game.exePath === "") {
      this.options.notify(this.tr("noExec"));
      return;
    }
    if (!(await this.exists(game.exePath))) {
      this.options.notify(this.tr("pathMissing"));
      return;
    }
    const meta = this.metaFor(game);
    if (CONTROL_RE.test(meta.launchArgs)) {
      this.options.notify(this.tr("invalidPath"));
      return;
    }
    const env: string[] = [];
    env.push(`PW_PREFIX_NAME=${shq(meta.prefix.trim() || "DEFAULT")}`);
    if (meta.proton.trim() !== "") env.push(`PW_WINE_USE=${shq(meta.proton.trim())}`);
    for (const line of meta.env.split("\n")) {
      const index = line.indexOf("=");
      if (index <= 0) continue;
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1);
      if (!KEY_RE.test(key)) continue;
      env.push(`${key}=${shq(value)}`);
    }
    const workDir = meta.workDir.trim() || game.folder || dirName(game.exePath);
    const args = meta.launchArgs.trim();
    await this.prepareLaunchDb(game.exePath, meta);
    const command = `${env.length > 0 ? `${env.join(" ")} ` : ""}portproton cli --launch ${shq(game.exePath)}${args !== "" ? ` ${args}` : ""}`;
    const script = `${workDir !== "" ? `cd ${shq(workDir)} 2>/dev/null; ` : ""}${command}`;
    await this.runDetached(
      ["sh", "-c", script],
      this.tr("jobLaunch", { name: this.displayName(game) }),
      "launch",
    );
    this.meta[this.metaKey(game)] = {
      ...meta,
      lastPlayed: Date.now(),
      playCount: meta.playCount + 1,
    };
    this.saveMeta();
  }

  private async configureGame(game: GameEntry): Promise<void> {
    if (!this.ready) {
      this.options.notify(this.tr("notReadyTitle"));
      return;
    }
    if (game.exePath === "") {
      this.options.notify(this.tr("noExec"));
      return;
    }
    if (!(await this.exists(game.exePath))) {
      this.options.notify(this.tr("pathMissing"));
      return;
    }
    await this.runDetached(
      ["portproton", game.exePath],
      this.tr("jobConfigure", { name: game.name }),
      "configure",
    );
  }

  private async removeGame(game: GameEntry): Promise<void> {
    if (game.source === "desktop") {
      const allowed =
        game.desktopPath.startsWith(`${this.ppRoot}/`) ||
        game.desktopPath.startsWith(`${this.home}/.local/share/applications/`);
      if (!allowed) {
        this.options.notify(this.tr("removeFailed"));
        return;
      }
      const confirmed = await this.options.confirm({
        title: this.tr("removeGameTitle"),
        message: this.tr("removeGameFile", { path: game.desktopPath }),
        confirmText: this.tr("removeShortcut"),
        cancelText: this.tr("cancel"),
        danger: true,
      });
      if (!confirmed) return;
      const result = await this.exec(["rm", "-f", "--", game.desktopPath]);
      if (result.code !== 0) {
        this.options.notify(this.tr("removeFailed"));
        return;
      }
      this.options.notify(this.tr("removedShortcut"));
      await this.refreshGames();
      return;
    }

    if (game.source === "manual") {
      const confirmed = await this.options.confirm({
        title: this.tr("removeGameTitle"),
        message: this.tr("removeGameManual"),
        confirmText: this.tr("delete"),
        cancelText: this.tr("cancel"),
        danger: true,
      });
      if (!confirmed) return;
      this.manualGames = this.manualGames.filter((path) => path !== game.exePath);
      this.saveStoredLists();
      this.options.notify(this.tr("removedGame"));
      await this.refreshGames();
      return;
    }

    const confirmed = await this.options.confirm({
      title: this.tr("removeGameTitle"),
      message: this.tr("removeGameHidden"),
      detail: game.exePath,
      confirmText: this.tr("removeShortcut"),
      cancelText: this.tr("cancel"),
      danger: true,
    });
    if (!confirmed) return;
    const key = game.exePath.toLowerCase();
    if (!this.hidden.includes(key)) this.hidden.push(key);
    this.saveStoredLists();
    this.options.notify(this.tr("removedGame"));
    await this.refreshGames();
  }

  private openFolder(path: string): void {
    if (path === "") return;
    void this.runRaw(["xdg-open", path]);
  }

  // ------------------------------------------------------------------
  // Prefixes
  // ------------------------------------------------------------------

  private async refreshPrefixes(token = this.navToken): Promise<void> {
    if (!this.ready) return;
    const [prefixes, activeWine, defaultPrefix] = await Promise.all([
      this.listDirs(this.prefixRoot),
      this.readActiveWine(),
      this.getConfVar("PW_PREFIX_NAME"),
    ]);
    this.prefixes = prefixes;
    this.activeWine = activeWine;
    this.defaultPrefix = defaultPrefix;
    if (token !== this.navToken || this.tab !== "prefixes") return;
    this.renderPrefixes();
  }

  private renderPrefixes(): void {
    const nameInput = h("input", {
      class: "pp-input",
      attrs: {
        type: "text",
        placeholder: this.tr("prefixCreatePlaceholder"),
        maxlength: "64",
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    const createForm = h(
      "form",
      {
        class: "pp-add-row",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.createPrefix(nameInput);
          },
        },
      },
      nameInput,
      h(
        "button",
        { class: "pp-action pp-primary", attrs: { type: "submit" } },
        icon("plus", 14),
        this.tr("createPrefix"),
      ),
    );

    const body = h(
      "div",
      { class: "pp-stack" },
      h(
        "div",
        { class: "pp-toolbar" },
        createForm,
        h("span", { class: "pp-toolbar-spacer" }),
        h(
          "button",
          {
            class: "pp-icon-button",
            attrs: {
              type: "button",
              title: this.tr("refresh"),
              "aria-label": this.tr("refresh"),
            },
            on: { click: () => void this.refreshPrefixes() },
          },
          icon("refresh", 16),
        ),
      ),
      h(
        "div",
        { class: "pp-list-head" },
        h("span", {
          class: "pp-count",
          text: this.tr("prefixCount", { count: this.prefixes.length }),
        }),
        h("span", { class: "pp-list-hint", text: this.tr("activeWine", { name: this.activeWine }) }),
      ),
    );

    if (this.prefixes.length === 0) {
      body.append(
        this.emptyState("layers", this.tr("emptyPrefixes"), this.tr("emptyPrefixesHint")),
      );
    } else {
      const list = h("div", { class: "pp-card-list" });
      for (const prefix of this.prefixes) {
        list.append(this.renderPrefixCard(prefix));
      }
      body.append(list);
    }
    replace(this.content, body);
  }

  private renderPrefixCard(prefix: PrefixEntry): HTMLElement {
    const path = this.prefixPath(prefix.name);
    const isDefault =
      this.defaultPrefix !== "" &&
      this.defaultPrefix.toLowerCase() === prefix.name.toLowerCase();
    return h(
      "article",
      { class: "pp-card" },
      h(
        "div",
        { class: "pp-card-head" },
        h("span", { class: "pp-card-icon" }, icon("layers", 18)),
        h(
          "div",
          { class: "pp-card-copy" },
          h(
            "div",
            { class: "pp-card-title-row" },
            h("b", { text: prefix.name }),
            isDefault ? h("span", { class: "pp-badge pp-badge-accent", text: this.tr("prefixDefault") }) : null,
          ),
          h("span", {
            class: "pp-card-sub",
            text: `${formatKb(prefix.sizeKb)} · ${path}`,
            attrs: { title: path, dir: "ltr" },
          }),
        ),
      ),
      h(
        "div",
        { class: "pp-actions" },
        this.prefixToolButton(prefix, "--winecfg", "winecfg"),
        this.prefixToolButton(prefix, "--winefile", "winefile"),
        this.prefixToolButton(prefix, "--winecmd", "winecmd"),
        this.prefixToolButton(prefix, "--winereg", "winereg"),
        this.prefixToolButton(prefix, "--wine_uninstaller", "uninstaller"),
        this.prefixToolButton(prefix, "--backup-prefix", "backup"),
        this.prefixToolButton(prefix, "--restore-prefix", "restore"),
        h(
          "button",
          {
            class: "pp-action",
            attrs: { type: "button" },
            on: { click: () => this.openFolder(path) },
          },
          icon("folder", 14),
          this.tr("openPrefixFolder"),
        ),
        h(
          "button",
          {
            class: "pp-action pp-danger",
            attrs: { type: "button" },
            on: { click: () => void this.deletePrefix(prefix) },
          },
          icon("trash", 14),
          this.tr("deletePrefix"),
        ),
      ),
    );
  }

  private prefixToolButton(
    prefix: PrefixEntry,
    flag: PrefixFlag,
    labelKey: string,
  ): HTMLButtonElement {
    const label = this.tr(labelKey);
    return h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: { click: () => void this.openPrefixTool(prefix, flag, labelKey) },
      },
      icon(
        flag === "--backup-prefix"
          ? "download"
          : flag === "--restore-prefix"
            ? "refresh"
            : "terminal",
        14,
      ),
      label,
    ) as HTMLButtonElement;
  }

  private prefixPath(name: string): string {
    return this.prefixRoot === "" ? "" : `${this.prefixRoot}/${name}`;
  }

  private async createPrefix(input: HTMLInputElement): Promise<void> {
    const name = input.value.trim();
    if (name === "" || name === "." || name === ".." || !PREFIX_RE.test(name)) {
      this.options.notify(this.tr("prefixNameInvalid"));
      return;
    }
    const path = this.prefixPath(name);
    if (await this.exists(path)) {
      this.options.notify(this.tr("prefixExists"));
      return;
    }
    const result = await this.exec(["mkdir", "-p", "--", path]);
    if (result.code !== 0) {
      this.options.notify(this.tr("prefixCreateFailed"));
      return;
    }
    input.value = "";
    this.options.notify(this.tr("prefixCreated"));
    await this.refreshPrefixes();
  }

  private async deletePrefix(prefix: PrefixEntry): Promise<void> {
    if (!PREFIX_RE.test(prefix.name)) return;
    const path = this.prefixPath(prefix.name);
    const confirmed = await this.options.confirm({
      title: this.tr("prefixDeleteTitle"),
      message: this.tr("prefixDeleteMessage", { name: prefix.name }),
      detail: this.tr("prefixDeleteDetail"),
      confirmText: this.tr("deletePrefix"),
      cancelText: this.tr("cancel"),
      danger: true,
    });
    if (!confirmed) return;
    const result = await this.exec(["rm", "-rf", "--", path]);
    if (result.code !== 0) {
      this.options.notify(this.tr("prefixDeleteFailed"));
      return;
    }
    this.options.notify(this.tr("prefixDeleted"));
    await this.refreshPrefixes();
  }

  private async openPrefixTool(
    prefix: PrefixEntry,
    flag: PrefixFlag,
    labelKey: string,
  ): Promise<void> {
    if (!this.ready) return;
    if (!PREFIX_RE.test(prefix.name)) return;
    const path = this.prefixPath(prefix.name);
    if (!(await this.exists(path))) {
      this.options.notify(this.tr("prefixPathMissing"));
      return;
    }
    const label = this.tr(labelKey);
    const title =
      flag === "--backup-prefix"
        ? this.tr("prefixBackupJob", { name: prefix.name })
        : flag === "--restore-prefix"
          ? this.tr("prefixRestoreJob", { name: prefix.name })
          : this.tr("prefixToolJob", { tool: label, name: prefix.name });
    const argv = ["portproton", flag, this.activeWine, path];
    if (flag === "--backup-prefix" || flag === "--restore-prefix") {
      await this.startJob({
        title,
        kind: "prefix",
        script: shJoin(argv),
        notifyOnDone: true,
      });
      return;
    }
    await this.runDetached(argv, title, "prefix");
  }

  // ------------------------------------------------------------------
  // Versions
  // ------------------------------------------------------------------

  private async refreshVersions(token = this.navToken): Promise<void> {
    if (!this.ready) return;
    const [versions, activeWine] = await Promise.all([
      this.listDirs(this.distRoot),
      this.readActiveWine(),
    ]);
    this.versions = versions;
    this.activeWine = activeWine;
    if (token !== this.navToken || this.tab !== "versions") return;
    this.renderVersions();
  }

  private renderVersions(): void {
    const geInstalled = this.versions.some(
      (version) => version.name.toUpperCase() === GE_DIR,
    );
    const installing = this.isJobActive("install");
    const installButton = h(
      "button",
      {
        class: "pp-action pp-primary",
        attrs: { type: "button", disabled: installing },
        on: { click: () => void this.installGe() },
      },
      icon("download", 14),
      this.tr(geInstalled ? "installGeAgain" : "installGe"),
    ) as HTMLButtonElement;
    installButton.disabled = installing;

    const body = h(
      "div",
      { class: "pp-stack" },
      h(
        "div",
        { class: "pp-toolbar" },
        installButton,
        h("span", { class: "pp-toolbar-spacer" }),
        h(
          "button",
          {
            class: "pp-icon-button",
            attrs: {
              type: "button",
              title: this.tr("refresh"),
              "aria-label": this.tr("refresh"),
            },
            on: { click: () => void this.refreshVersions() },
          },
          icon("refresh", 16),
        ),
      ),
      h("div", { class: "pp-inline-note" }, h("span", { text: this.tr("geHint") })),
      h(
        "div",
        { class: "pp-list-head" },
        h("span", {
          class: "pp-count",
          text: this.tr("versionCount", { count: this.versions.length }),
        }),
        h("span", {
          class: "pp-list-hint",
          text: this.tr("defaultVersion", { name: this.activeWine }),
        }),
      ),
    );

    if (this.versions.length === 0) {
      body.append(
        this.emptyState("download", this.tr("emptyVersions"), this.tr("emptyVersionsHint")),
      );
    } else {
      const list = h("div", { class: "pp-card-list" });
      for (const version of this.versions) {
        list.append(this.renderVersionCard(version));
      }
      body.append(list);
    }
    replace(this.content, body);
  }

  private renderVersionCard(version: VersionEntry): HTMLElement {
    const path = `${this.distRoot}/${version.name}`;
    const isActive =
      this.activeWine !== "" &&
      version.name.toLowerCase() === this.activeWine.toLowerCase();
    const isGe = version.name.toUpperCase() === GE_DIR;
    const defaultButton = h(
      "button",
      {
        class: `pp-action ${isActive ? "" : "pp-primary"}`,
        attrs: { type: "button", disabled: isActive },
        on: { click: () => void this.setDefaultVersion(version) },
      },
      icon("check", 14),
      this.tr(isActive ? "activeVersion" : "setDefault"),
    ) as HTMLButtonElement;
    defaultButton.disabled = isActive;

    return h(
      "article",
      { class: `pp-card ${isActive ? "active" : ""}` },
      h(
        "div",
        { class: "pp-card-head" },
        h("span", { class: "pp-card-icon" }, icon("layers", 18)),
        h(
          "div",
          { class: "pp-card-copy" },
          h(
            "div",
            { class: "pp-card-title-row" },
            h("b", { text: version.name }),
            isActive
              ? h("span", { class: "pp-badge pp-badge-accent", text: this.tr("activeVersion") })
              : null,
            isGe
              ? h("span", { class: "pp-badge", text: this.tr("installedBadge") })
              : null,
          ),
          h("span", {
            class: "pp-card-sub",
            text: `${this.tr("sizeLabel", { size: formatKb(version.sizeKb) })} · ${path}`,
            attrs: { title: path, dir: "ltr" },
          }),
        ),
      ),
      h(
        "div",
        { class: "pp-actions" },
        defaultButton,
        h(
          "button",
          {
            class: "pp-action",
            attrs: { type: "button" },
            on: { click: () => this.openFolder(path) },
          },
          icon("folder", 14),
          this.tr("openFolder"),
        ),
        h(
          "button",
          {
            class: "pp-action pp-danger",
            attrs: { type: "button" },
            on: { click: () => void this.removeVersion(version, isActive) },
          },
          icon("trash", 14),
          this.tr("removeVersion"),
        ),
      ),
    );
  }

  private async setDefaultVersion(version: VersionEntry): Promise<void> {
    if (!VERSION_RE.test(version.name) || version.name === "." || version.name === "..") {
      this.options.notify(this.tr("versionInvalid"));
      return;
    }
    const result = await this.exec([
      "portproton",
      "cli",
      "--set-user-conf",
      "PW_WINE_USE",
      version.name,
    ]);
    if (result.code !== 0) {
      this.options.notify(this.tr("defaultSetFailed"));
      return;
    }
    this.options.notify(this.tr("defaultSet", { name: version.name }));
    await this.refreshVersions();
  }

  private async removeVersion(version: VersionEntry, active: boolean): Promise<void> {
    if (!VERSION_RE.test(version.name) || version.name === "." || version.name === "..") {
      this.options.notify(this.tr("versionInvalid"));
      return;
    }
    const isActive =
      active ||
      (this.activeWine !== "" && version.name.toLowerCase() === this.activeWine.toLowerCase());
    if (isActive) {
      // Deleting the active build would leave PW_WINE_USE pointing at a
      // missing directory; make the user choose another build first.
      this.options.notify(this.tr("versionRemoveActive"));
      return;
    }
    const path = `${this.distRoot}/${version.name}`;
    const confirmed = await this.options.confirm({
      title: this.tr("versionRemoveTitle"),
      message: this.tr("versionRemoveMessage", { name: version.name }),
      detail: path,
      confirmText: this.tr("removeVersion"),
      cancelText: this.tr("cancel"),
      danger: true,
    });
    if (!confirmed) return;
    const result = await this.exec(["rm", "-rf", "--", path]);
    if (result.code !== 0) {
      this.options.notify(this.tr("versionRemoveFailed"));
      return;
    }
    this.options.notify(this.tr("versionRemoved"));
    await this.refreshVersions();
  }

  private async installGe(): Promise<void> {
    if (!this.ready) {
      this.options.notify(this.tr("notReadyTitle"));
      return;
    }
    if (this.isJobActive("install")) return;
    const tools = await this.runRaw([
      "sh",
      "-c",
      "command -v curl >/dev/null 2>&1 && printf 'curl '; command -v tar >/dev/null 2>&1 && printf 'tar'",
    ]);
    if (!tools.includes("curl") || !tools.includes("tar")) {
      this.options.notify(this.tr("installRequires"));
      return;
    }
    const total = await this.fetchGeSize();
    const sizeText = total > 0 ? ` (${formatBytes(total)})` : "";
    const confirmed = await this.options.confirm({
      title: this.tr("installTitle"),
      message: this.tr("installMessage"),
      detail: `${this.tr("installDetail")}${sizeText}`,
      confirmText: this.tr("installGe"),
      cancelText: this.tr("cancel"),
    });
    if (!confirmed) return;

    const part = `${this.cacheDir}/${GE_PROTON}.tar.gz.part`;
    const archive = `${this.cacheDir}/${GE_PROTON}.tar.gz`;
    const target = `${this.distRoot}/${GE_DIR}`;
    const temporary = `${target}.tmp`;
    const previous = `${target}.old`;
    const script = [
      "set -eu",
      `DEST=${shq(this.distRoot)}`,
      `CACHE=${shq(this.cacheDir)}`,
      `PART=${shq(part)}`,
      `ARCHIVE=${shq(archive)}`,
      `TARGET=${shq(target)}`,
      `TEMP=${shq(temporary)}`,
      `PREVIOUS=${shq(previous)}`,
      'mkdir -p "$DEST" "$CACHE"',
      'rm -f "$PART"',
      `printf 'phase=download\\n' > "$STATUS"`,
      `curl -L --fail --retry 3 --connect-timeout 20 --speed-limit 1024 --speed-time 60 -sS -o "$PART" ${shq(GE_URL)}`,
      'mv -f "$PART" "$ARCHIVE"',
      `printf 'phase=extract\\n' > "$STATUS"`,
      'rm -rf "$TEMP" "$PREVIOUS"',
      'mkdir -p "$TEMP"',
      'tar -xzf "$ARCHIVE" -C "$TEMP" --strip-components=1',
      'if [ ! -f "$TEMP/proton" ]; then',
      '  printf "PortProton: extracted archive has no proton launcher\\n" >&2',
      "  exit 4",
      "fi",
      'if [ -d "$TARGET" ]; then mv "$TARGET" "$PREVIOUS"; fi',
      'mv "$TEMP" "$TARGET"',
      'rm -rf "$PREVIOUS"',
      'rm -f "$ARCHIVE"',
      `printf 'phase=done\\n' > "$STATUS"`,
    ].join("\n");

    const job = await this.startJob({
      title: this.tr("installJob"),
      kind: "install",
      script,
      progressFile: part,
      total,
      onDone: (code) => {
        if (code === 0) {
          this.options.notify(this.tr("installDone"));
        } else {
          this.options.notify(this.tr("installFailed"));
        }
        if (this.tab === "versions") void this.refreshVersions();
      },
    });
    if (job !== null) {
      this.options.notify(this.tr("installStarted"));
      if (this.tab === "versions") this.renderVersions();
    }
  }

  private async fetchGeSize(): Promise<number> {
    const output = await this.runRaw([
      "sh",
      "-c",
      `curl -sIL --max-time 20 ${shq(GE_URL)} 2>/dev/null | tr -d '\\r' | awk 'tolower($1)=="content-length:" { value=$2 } END { print value }'`,
    ]);
    const total = Number.parseInt(output.trim(), 10);
    return Number.isFinite(total) && total > 0 ? total : 0;
  }

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------

  private async refreshSettings(token = this.navToken): Promise<void> {
    if (!this.ready) return;
    const [conf, ppdbGames, presets, prefixes, versions, activeWine] =
      await Promise.all([
        this.readUserConfMap(),
        this.scanPpdbGames(),
        this.scanPresets(),
        this.listDirs(this.prefixRoot),
        this.listDirs(this.distRoot),
        this.readActiveWine(),
      ]);
    this.conf = [...conf.entries()]
      .map(([key, value]) => ({ key, value }))
      .sort((left, right) => left.key.localeCompare(right.key));
    this.ppdbGames = ppdbGames;
    this.presets = presets;
    this.prefixes = prefixes;
    this.versions = versions;
    this.activeWine = activeWine;
    if (this.selectedPreset !== "" && !presets.some((preset) => preset.name === this.selectedPreset)) {
      this.selectedPreset = "";
      this.presetText = "";
      this.presetValues = new Map();
    }
    if (
      this.selectedPpdb !== "" &&
      !ppdbGames.some((game) => game.exePath === this.selectedPpdb)
    ) {
      // Keep a manually typed path, but drop stale discovered entries.
      const stillManual = this.selectedPpdb.startsWith("/");
      if (!stillManual) {
        this.selectedPpdb = "";
        this.ppdbValues = new Map();
      }
    }
    if (token !== this.navToken || this.tab !== "settings") return;
    this.renderSettings();
  }

  private renderSettings(): void {
    const confSearch = h("input", {
      class: "pp-input pp-search",
      attrs: {
        type: "search",
        placeholder: this.tr("searchSettings"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    confSearch.value = this.confFilter;
    confSearch.addEventListener("input", () => {
      this.confFilter = confSearch.value;
      this.fillConfRows();
    });

    const confBody = h("div", { class: "pp-settings-rows" });
    this.confRowsEl = confBody;
    const keyInput = h("input", {
      class: "pp-input",
      attrs: { type: "text", placeholder: this.tr("keyPlaceholder"), spellcheck: "false" },
    }) as HTMLInputElement;
    const valueInput = h("input", {
      class: "pp-input",
      attrs: { type: "text", placeholder: this.tr("valuePlaceholder"), spellcheck: "false" },
    }) as HTMLInputElement;
    const addForm = h(
      "form",
      {
        class: "pp-add-row",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.addConf(keyInput, valueInput);
          },
        },
      },
      keyInput,
      valueInput,
      h(
        "button",
        { class: "pp-action", attrs: { type: "submit" } },
        icon("plus", 14),
        this.tr("add"),
      ),
    );

    const globalSection = h(
      "section",
      { class: "pp-section" },
      h(
        "div",
        { class: "pp-section-head" },
        h("b", { text: this.tr("globalSettings") }),
        h(
          "button",
          {
            class: "pp-icon-button",
            attrs: {
              type: "button",
              title: this.tr("reload"),
              "aria-label": this.tr("reload"),
            },
            on: { click: () => void this.refreshSettings() },
          },
          icon("refresh", 15),
        ),
      ),
      h("p", { class: "pp-hint", text: this.tr("globalHint") }),
      h("code", { class: "pp-path-line", text: this.tr("settingsFile", { path: this.userConfPath }) }),
      confSearch,
      addForm,
      confBody,
    );

    this.presetListEl = h("div", { class: "pp-preset-list" });
    this.presetPreviewEl = h("div", { class: "pp-preset-preview" });

    const defaultsMap = new Map(this.conf.map((entry) => [entry.key, entry.value]));
    const defaultFields: HTMLElement[] = [];
    for (const field of PPDB_FIELDS) {
      const current = defaultsMap.get(field.key) ?? "";
      if (field.kind === "bool") {
        const checkbox = h("input", {
          class: "pp-checkbox",
          attrs: { type: "checkbox", "data-default-key": field.key },
        }) as HTMLInputElement;
        checkbox.checked = isTruthy(current);
        defaultFields.push(
          h("label", { class: "pp-check" }, checkbox, h("span", { text: this.tr(field.label) })),
        );
        continue;
      }
      let control: HTMLInputElement | HTMLSelectElement;
      if (field.kind === "wine" || field.kind === "prefix") {
        const select = h("select", {
          class: "pp-input",
          attrs: { "data-default-key": field.key },
        }) as HTMLSelectElement;
        select.append(
          h("option", { attrs: { value: "", selected: current === "" }, text: this.tr("fieldUnset") }),
        );
        const names =
          field.kind === "wine"
            ? this.versions.map((version) => version.name)
            : this.prefixes.map((prefix) => prefix.name);
        if (current !== "" && !names.includes(current)) names.unshift(current);
        for (const name of names) {
          select.append(
            h("option", { attrs: { value: name, selected: name === current }, text: name }),
          );
        }
        control = select;
      } else {
        const input = h("input", {
          class: "pp-input",
          attrs: {
            type: "text",
            spellcheck: "false",
            "data-default-key": field.key,
            placeholder: field.placeholder ?? "",
          },
        }) as HTMLInputElement;
        input.value = current;
        control = input;
      }
      defaultFields.push(
        h(
          "label",
          { class: "pp-field" },
          h("span", { class: "pp-field-label", text: this.tr(field.label) }),
          control,
        ),
      );
    }
    const defaultsSection = h(
      "section",
      { class: "pp-section" },
      h("div", { class: "pp-section-head" }, h("b", { text: this.tr("defaultLaunch") })),
      h("p", { class: "pp-hint", text: this.tr("defaultLaunchHint") }),
      h("div", { class: "pp-default-fields" }, ...defaultFields),
      h(
        "div",
        { class: "pp-actions" },
        h(
          "button",
          {
            class: "pp-action pp-primary",
            attrs: { type: "button" },
            on: {
              click: async () => {
                let failed = "";
                let changed = false;
                for (const control of defaultsSection.querySelectorAll<
                  HTMLInputElement | HTMLSelectElement
                >("[data-default-key]")) {
                  const key = control.dataset.defaultKey ?? "";
                  if (!KEY_RE.test(key)) continue;
                  const value =
                    control instanceof HTMLInputElement && control.type === "checkbox"
                      ? control.checked
                        ? "1"
                        : "0"
                      : control.value.trim();
                  if (
                    value === "" &&
                    !(control instanceof HTMLInputElement && control.type === "checkbox")
                  ) {
                    continue;
                  }
                  const result = await this.exec([
                    "portproton",
                    "cli",
                    "--set-user-conf",
                    key,
                    value,
                  ]);
                  if (result.code === 0) changed = true;
                  else if (failed === "") failed = `${key}: ${result.out !== "" ? result.out : result.code}`;
                }
                if (failed !== "") {
                  this.options.notify(`${this.tr("defaultsFailed")}: ${failed}`);
                  return;
                }
                if (changed) {
                  this.options.notify(this.tr("defaultsSaved"));
                  await this.refreshSettings();
                }
              },
            },
          },
          icon("check", 14),
          this.tr("save"),
        ),
      ),
    );

    const presetSection = h(
      "section",
      { class: "pp-section" },
      h(
        "div",
        { class: "pp-section-head" },
        h("b", { text: this.tr("presets") }),
        h(
          "button",
          {
            class: "pp-icon-button",
            attrs: {
              type: "button",
              title: this.tr("presetOpenFolder"),
              "aria-label": this.tr("presetOpenFolder"),
            },
            on: { click: () => this.openFolder(this.presetRoot) },
          },
          icon("folder", 15),
        ),
      ),
      h("p", { class: "pp-hint", text: this.tr("presetsHint") }),
      this.presetListEl,
      this.presetPreviewEl,
    );

    const ppdbSection = this.renderPpdbSection();

    const settingsGrid = h(
      "div",
      { class: "pp-settings-grid" },
      globalSection,
      defaultsSection,
      presetSection,
      ppdbSection,
    );

    replace(
      this.content,
      h(
        "div",
        { class: "pp-stack" },
        h(
          "div",
          { class: "pp-toolbar" },
          h("b", { class: "pp-section-title", text: this.tr("tabSettings") }),
          h("span", { class: "pp-toolbar-spacer" }),
          h(
            "button",
            {
              class: "pp-icon-button",
              attrs: {
                type: "button",
                title: this.tr("refresh"),
                "aria-label": this.tr("refresh"),
              },
              on: { click: () => void this.refreshSettings() },
            },
            icon("refresh", 16),
          ),
        ),
        settingsGrid,
      ),
    );
    this.fillConfRows();
    this.fillPresetList();
    this.renderPresetPreview();
    this.renderPpdbForm();
  }

  private fillConfRows(): void {
    const container = this.confRowsEl;
    if (container === null) return;
    const query = this.confFilter.trim().toLowerCase();
    const rows =
      query === ""
        ? this.conf
        : this.conf.filter(
            (entry) =>
              entry.key.toLowerCase().includes(query) ||
              entry.value.toLowerCase().includes(query),
          );
    if (rows.length === 0) {
      replace(
        container,
        this.emptyState(
          "settings",
          this.tr("emptySettings"),
          this.tr("emptySettingsHint"),
        ),
      );
      return;
    }
    replace(
      container,
      ...rows.map((entry) => {
        const value = h("input", {
          class: "pp-input pp-conf-value",
          attrs: { type: "text", spellcheck: "false", title: entry.value },
        }) as HTMLInputElement;
        value.value = entry.value;
        return h(
          "div",
          { class: "pp-setting-row" },
          h("code", { class: "pp-key", text: entry.key, attrs: { title: entry.key } }),
          value,
          h(
            "button",
            {
              class: "pp-icon-button",
              attrs: {
                type: "button",
                title: this.tr("save"),
                "aria-label": this.tr("save"),
              },
              on: { click: () => void this.saveConf(entry.key, value.value) },
            },
            icon("check", 15),
          ),
          h(
            "button",
            {
              class: "pp-icon-button pp-danger",
              attrs: {
                type: "button",
                title: this.tr("delete"),
                "aria-label": this.tr("delete"),
              },
              on: { click: () => void this.deleteConf(entry) },
            },
            icon("trash", 15),
          ),
        );
      }),
    );
  }

  private async addConf(keyInput: HTMLInputElement, valueInput: HTMLInputElement): Promise<void> {
    const key = keyInput.value.trim();
    if (key === "") {
      this.options.notify(this.tr("emptyKey"));
      return;
    }
    if (!KEY_RE.test(key)) {
      this.options.notify(this.tr("invalidKey"));
      return;
    }
    if (this.conf.some((entry) => entry.key === key)) {
      this.options.notify(this.tr("keyExists"));
      return;
    }
    if (await this.saveConf(key, valueInput.value)) {
      keyInput.value = "";
      valueInput.value = "";
      await this.refreshSettings();
    }
  }

  private async saveConf(key: string, value: string): Promise<boolean> {
    if (!KEY_RE.test(key)) {
      this.options.notify(this.tr("invalidKey"));
      return false;
    }
    const result = await this.exec([
      "portproton",
      "cli",
      "--set-user-conf",
      key,
      value,
    ]);
    if (result.code !== 0) {
      this.options.notify(
        `${this.tr("settingSaveFailed")}: ${result.out !== "" ? result.out : this.tr("commandFailed", { code: result.code })}`,
      );
      return false;
    }
    const existing = this.conf.find((entry) => entry.key === key);
    if (existing !== undefined) existing.value = value;
    else this.conf.push({ key, value });
    this.conf.sort((left, right) => left.key.localeCompare(right.key));
    this.options.notify(this.tr("settingSaved"));
    return true;
  }

  private async deleteConf(entry: ConfEntry): Promise<void> {
    const confirmed = await this.options.confirm({
      title: this.tr("settingDeleteTitle"),
      message: this.tr("settingDeleteMessage", { key: entry.key }),
      confirmText: this.tr("delete"),
      cancelText: this.tr("cancel"),
      danger: true,
    });
    if (!confirmed) return;
    const result = await this.exec([
      "portproton",
      "cli",
      "--delete-user-conf",
      entry.key,
    ]);
    if (result.code !== 0) {
      this.options.notify(this.tr("settingDeleteFailed"));
      return;
    }
    this.options.notify(this.tr("settingDeleted"));
    await this.refreshSettings();
  }

  private renderPpdbSection(): HTMLElement {
    const select = h("select", { class: "pp-input" }) as HTMLSelectElement;
    select.append(
      h("option", {
        attrs: { value: "", selected: this.selectedPpdb === "" },
        text: this.tr("selectGame"),
      }),
    );
    for (const game of this.ppdbGames) {
      select.append(
        h("option", {
          attrs: {
            value: game.exePath,
            title: game.ppdbPath,
            selected: game.exePath === this.selectedPpdb,
          },
          text: `${game.name} — ${game.exePath}`,
        }),
      );
    }
    if (
      this.selectedPpdb !== "" &&
      !this.ppdbGames.some((game) => game.exePath === this.selectedPpdb)
    ) {
      select.append(
        h("option", {
          attrs: { value: this.selectedPpdb, selected: true },
          text: this.selectedPpdb,
        }),
      );
    }
    select.addEventListener("change", () => {
      this.selectedPpdb = select.value;
      void this.loadPpdb(select.value, false);
    });

    const manualInput = h("input", {
      class: "pp-input",
      attrs: {
        type: "text",
        placeholder: this.tr("gamePathPlaceholder"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    manualInput.value = this.selectedPpdb;
    const loadButton = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button" },
        on: {
          click: () => {
            this.selectedPpdb = manualInput.value.trim();
            void this.loadPpdb(this.selectedPpdb, false);
          },
        },
      },
      icon("refresh", 14),
      this.tr("loadGame"),
    );
    const configureButton = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button", disabled: this.selectedPpdb === "" },
        on: { click: () => void this.configurePpdb() },
      },
      icon("settings", 14),
      this.tr("gameConfigurator"),
    ) as HTMLButtonElement;
    configureButton.disabled = this.selectedPpdb === "";

    const form = h("div", { class: "pp-ppdb-form" });
    this.ppdbFormEl = form;
    const saveButton = h(
      "button",
      {
        class: "pp-action pp-primary",
        attrs: { type: "button", disabled: this.selectedPpdb === "" },
        on: { click: () => void this.savePpdb() },
      },
      icon("check", 14),
      this.tr("save"),
    ) as HTMLButtonElement;
    saveButton.disabled = this.selectedPpdb === "";

    return h(
      "section",
      { class: "pp-section pp-section-wide" },
      h(
        "div",
        { class: "pp-section-head" },
        h("b", { text: this.tr("perGame") }),
        h("span", { class: "pp-toolbar-spacer" }),
        saveButton,
      ),
      h("p", { class: "pp-hint", text: this.tr("perGameHint") }),
      h(
        "div",
        { class: "pp-ppdb-picker" },
        select,
        h(
          "div",
          { class: "pp-add-row" },
          manualInput,
          loadButton,
          configureButton,
        ),
      ),
      this.selectedPpdb === ""
        ? h(
            "div",
            { class: "pp-inline-note" },
            h("span", {
              text: this.ppdbGames.length === 0 ? this.tr("noPpdbHint") : this.tr("ppdbMissing"),
            }),
          )
        : h("code", {
            class: "pp-path-line",
            text: this.tr("ppdbPath", { path: `${this.selectedPpdb}.ppdb` }),
          }),
      this.selectedPpdb === ""
        ? null
        : h("p", { class: "pp-hint", text: this.tr("ppdbDefaultsHint") }),
      form,
    );
  }

  private renderPpdbForm(): void {
    const form = this.ppdbFormEl;
    if (form === null) return;
    if (this.selectedPpdb === "") {
      replace(form);
      return;
    }
    const children: HTMLElement[] = [];
    for (const field of PPDB_FIELDS) {
      const current = this.ppdbValues.get(field.key) ?? "";
      const label = h("span", { class: "pp-field-label", text: this.tr(field.label) });
      if (field.kind === "bool") {
        const checkbox = h("input", {
          class: "pp-checkbox",
          attrs: { type: "checkbox", "data-ppdb-key": field.key },
        }) as HTMLInputElement;
        checkbox.checked = isTruthy(current);
        children.push(
          h(
            "label",
            { class: "pp-check" },
            checkbox,
            h("span", { text: this.tr(field.label) }),
          ),
        );
        continue;
      }
      let control: HTMLInputElement | HTMLSelectElement;
      if (field.kind === "wine" || field.kind === "prefix") {
        const select = h("select", {
          class: "pp-input",
          attrs: { "data-ppdb-key": field.key },
        }) as HTMLSelectElement;
        select.append(
          h("option", {
            attrs: { value: "", selected: current === "" },
            text: this.tr("fieldUnset"),
          }),
        );
        const names =
          field.kind === "wine"
            ? this.versions.map((version) => version.name)
            : this.prefixes.map((prefix) => prefix.name);
        if (current !== "" && !names.includes(current)) names.unshift(current);
        for (const name of names) {
          select.append(
            h("option", {
              attrs: { value: name, selected: name === current },
              text: name,
            }),
          );
        }
        control = select;
      } else {
        const input = h("input", {
          class: "pp-input",
          attrs: {
            type: "text",
            spellcheck: "false",
            "data-ppdb-key": field.key,
            placeholder: field.placeholder ?? "",
          },
        }) as HTMLInputElement;
        input.value = current;
        control = input;
      }
      children.push(
        h("label", { class: "pp-field" }, label, control),
      );
    }
    replace(form, ...children);
  }

  private async loadPpdb(game: string, quiet: boolean): Promise<void> {
    if (game === "" || !game.startsWith("/") || CONTROL_RE.test(game)) {
      this.selectedPpdb = "";
      this.ppdbValues = new Map();
      if (this.tab === "settings") this.renderSettings();
      return;
    }
    if (!GAME_EXT.test(game)) {
      this.options.notify(this.tr("gamePathHint"));
      this.selectedPpdb = "";
      this.ppdbValues = new Map();
      if (this.tab === "settings") this.renderSettings();
      return;
    }
    const result = await this.exec(["portproton", "cli", "--show-ppdb", game]);
    let values = result.code === 0 ? parseAssignments(result.out) : new Map<string, string>();
    if (values.size === 0) {
      const file = `${game}.ppdb`;
      const text = await this.readFile(file);
      values = parseAssignments(text);
    }
    this.selectedPpdb = game;
    this.ppdbValues = values;
    if (this.tab === "settings") this.renderSettings();
    if (!quiet) {
      this.options.notify(
        values.size === 0 ? this.tr("ppdbMissing") : this.tr("ppdbLoaded"),
      );
    }
  }

  private async savePpdb(): Promise<void> {
    if (this.selectedPpdb === "") {
      this.options.notify(this.tr("ppdbMissing"));
      return;
    }
    const form = this.ppdbFormEl;
    if (form === null) return;
    const values: { key: string; value: string }[] = [];
    for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      "[data-ppdb-key]",
    )) {
      const key = control.dataset.ppdbKey ?? "";
      if (!KEY_RE.test(key)) continue;
      let value = "";
      if (control instanceof HTMLInputElement && control.type === "checkbox") {
        value = control.checked ? "1" : "0";
      } else {
        value = control.value.trim();
      }
      if (value === "") continue;
      values.push({ key, value });
    }
    if (values.length === 0) return;
    let failed = "";
    for (const entry of values) {
      const result = await this.exec([
        "portproton",
        "cli",
        "--edit-db",
        this.selectedPpdb,
        `${entry.key}=${entry.value}`,
      ]);
      if (result.code !== 0 && failed === "") {
        failed = `${entry.key}: ${result.out !== "" ? result.out : result.code}`;
      }
    }
    if (failed !== "") {
      this.options.notify(`${this.tr("ppdbSaveFailed")}: ${failed}`);
      return;
    }
    this.options.notify(this.tr("ppdbSaved"));
    await this.loadPpdb(this.selectedPpdb, true);
  }

  private async configurePpdb(): Promise<void> {
    if (this.selectedPpdb === "") {
      this.options.notify(this.tr("ppdbMissing"));
      return;
    }
    if (!(await this.exists(this.selectedPpdb))) {
      this.options.notify(this.tr("pathMissing"));
      return;
    }
    await this.runDetached(
      ["portproton", this.selectedPpdb],
      this.tr("jobConfigure", { name: baseName(this.selectedPpdb) }),
      "configure",
    );
  }

  private fillPresetList(): void {
    const list = this.presetListEl;
    if (list === null) return;
    if (this.presets.length === 0) {
      replace(list, this.emptyState("file", this.tr("emptyPresets")));
      return;
    }
    replace(
      list,
      ...this.presets.map((preset) =>
        h(
          "button",
          {
            class: `pp-preset ${preset.name === this.selectedPreset ? "active" : ""}`,
            attrs: { type: "button", title: preset.path },
            on: { click: () => void this.selectPreset(preset) },
          },
          icon("file", 14),
          h("span", { class: "pp-preset-name", text: preset.name }),
        ),
      ),
    );
  }

  private async selectPreset(preset: PresetEntry): Promise<void> {
    this.selectedPreset = preset.name;
    const text = (await this.readFile(preset.path)).slice(0, 30000);
    if (this.selectedPreset !== preset.name) return;
    this.presetText = text;
    this.presetValues = parseAssignments(this.presetText);
    this.fillPresetList();
    this.renderPresetPreview();
  }

  private renderPresetPreview(): void {
    const container = this.presetPreviewEl;
    if (container === null) return;
    const preset = this.presets.find((entry) => entry.name === this.selectedPreset);
    if (preset === undefined) {
      replace(container, h("p", { class: "pp-hint", text: this.tr("presetSelect") }));
      return;
    }
    const applyGlobal = h(
      "button",
      {
        class: "pp-action",
        attrs: { type: "button", disabled: this.presetValues.size === 0 },
        on: { click: () => void this.applyPreset("global") },
      },
      icon("download", 14),
      this.tr("applyGlobal"),
    ) as HTMLButtonElement;
    applyGlobal.disabled = this.presetValues.size === 0;
    const applyGame = h(
      "button",
      {
        class: "pp-action",
        attrs: {
          type: "button",
          disabled: this.presetValues.size === 0 || this.selectedPpdb === "",
        },
        on: { click: () => void this.applyPreset("game") },
      },
      icon("play", 14),
      this.tr("applyGame"),
    ) as HTMLButtonElement;
    applyGame.disabled = this.presetValues.size === 0 || this.selectedPpdb === "";

    replace(
      container,
      h(
        "div",
        { class: "pp-preset-preview-head" },
        h("b", { text: preset.name }),
        h("span", {
          class: "pp-meta",
          text: this.tr("presetKeys", { count: this.presetValues.size }),
        }),
      ),
      h("code", {
        class: "pp-path-line",
        text: this.tr("presetFile", { path: preset.path }),
        attrs: { dir: "ltr" },
      }),
      this.presetValues.size === 0
        ? h("p", { class: "pp-hint", text: this.tr("presetInvalid") })
        : h("pre", {
            class: "pp-preset-text",
            text: this.presetText.slice(0, 12000),
          }),
      h("div", { class: "pp-actions" }, applyGlobal, applyGame),
    );
  }

  private async applyPreset(target: "global" | "game"): Promise<void> {
    if (this.presetsBusy) return;
    const preset = this.presets.find((entry) => entry.name === this.selectedPreset);
    if (preset === undefined || this.presetValues.size === 0) {
      this.options.notify(this.tr("presetInvalid"));
      return;
    }
    if (target === "game" && this.selectedPpdb === "") {
      this.options.notify(this.tr("presetGameRequired"));
      return;
    }
    const confirmed = await this.options.confirm({
      title: this.tr("presetApplyTitle"),
      message:
        target === "global"
          ? this.tr("presetApplyGlobalMessage", { name: preset.name })
          : this.tr("presetApplyGameMessage", {
              name: preset.name,
              game: this.selectedPpdb,
            }),
      confirmText: target === "global" ? this.tr("applyGlobal") : this.tr("applyGame"),
      cancelText: this.tr("cancel"),
    });
    if (!confirmed) return;
    this.presetsBusy = true;
    let applied = 0;
    let failed = "";
    try {
      for (const [key, value] of this.presetValues) {
        if (!KEY_RE.test(key)) continue;
        const argv =
          target === "global"
            ? ["portproton", "cli", "--set-user-conf", key, value]
            : ["portproton", "cli", "--edit-db", this.selectedPpdb, `${key}=${value}`];
        const result = await this.exec(argv);
        if (result.code === 0) applied += 1;
        else if (failed === "") failed = `${key}: ${result.out !== "" ? result.out : result.code}`;
      }
    } finally {
      this.presetsBusy = false;
    }
    if (failed !== "") {
      this.options.notify(`${this.tr("presetApplyFailed")}: ${failed}`);
      return;
    }
    this.options.notify(
      target === "global"
        ? this.tr("presetAppliedGlobal")
        : this.tr("presetAppliedGame"),
    );
    if (target === "global") await this.refreshSettings();
    else await this.loadPpdb(this.selectedPpdb, true);
  }

  // ------------------------------------------------------------------
  // Logs
  // ------------------------------------------------------------------

  private async refreshLogs(token = this.navToken): Promise<void> {
    if (this.home === "") {
      this.renderLogs("", 0, 0);
      return;
    }
    const path = this.logPath;
    const script = [
      `f=${shq(path)}`,
      'if [ -f "$f" ]; then',
      "  printf '__PP_META__\\n'",
      "  stat -c '%s %Y' \"$f\" 2>/dev/null || printf '0 0'",
      "  printf '\\n__PP_TEXT__\\n'",
      "  tail -n 500 -- \"$f\" 2>/dev/null",
      "else",
      "  printf '__PP_META__\\n0 0\\n__PP_TEXT__\\n'",
      "fi",
    ].join("\n");
    const output = await this.runRaw(["sh", "-c", script]);
    const match = /__PP_META__\r?\n([^\n]*)\r?\n__PP_TEXT__\r?\n?([\s\S]*)$/.exec(output);
    let meta = "0 0";
    let text = output;
    if (match !== null) {
      meta = match[1] ?? "0 0";
      text = match[2] ?? "";
    }
    const [sizeText = "0", timeText = "0"] = meta.trim().split(/\s+/);
    const size = Number.parseInt(sizeText, 10);
    const time = Number.parseInt(timeText, 10);
    if (token !== this.navToken || this.tab !== "logs") return;
    this.renderLogs(text, Number.isFinite(size) ? size : 0, Number.isFinite(time) ? time : 0);
  }

  private renderLogs(text: string, size: number, modified: number): void {
    const main = h(
      "button",
      {
        class: `pp-segment ${this.logKind === "main" ? "active" : ""}`,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.logKind = "main";
            void this.refreshLogs();
          },
        },
      },
      icon("terminal", 14),
      this.tr("logTabMain"),
    );
    const debug = h(
      "button",
      {
        class: `pp-segment ${this.logKind === "debug" ? "active" : ""}`,
        attrs: { type: "button" },
        on: {
          click: () => {
            this.logKind = "debug";
            void this.refreshLogs();
          },
        },
      },
      icon("terminal", 14),
      this.tr("logTabDebug"),
    );
    const lines = text === "" ? 0 : text.split(/\r?\n/).length;
    const header = h(
      "div",
      { class: "pp-toolbar" },
      h("div", { class: "pp-segments" }, main, debug),
      h("span", { class: "pp-toolbar-spacer" }),
      h("span", {
        class: "pp-meta",
        text:
          text === ""
            ? this.tr("logMissing")
            : this.tr("logMeta", {
                lines,
                size: formatBytes(size),
                time: formatDate(modified, this.options.lang),
              }),
      }),
      h(
        "button",
        {
          class: "pp-icon-button",
          attrs: {
            type: "button",
            title: this.tr("logOpenFolder"),
            "aria-label": this.tr("logOpenFolder"),
          },
          on: { click: () => this.openFolder(this.ppRoot) },
        },
        icon("folder", 15),
      ),
      h(
        "button",
        {
          class: "pp-icon-button",
          attrs: {
            type: "button",
            title: this.tr("refreshLog"),
            "aria-label": this.tr("refreshLog"),
          },
          on: { click: () => void this.refreshLogs() },
        },
        icon("refresh", 15),
      ),
    );
    const logBox =
      text === ""
        ? this.emptyState("terminal", this.tr("logMissing"))
        : h("pre", { class: "pp-log-pre", text });
    replace(
      this.content,
      h(
        "div",
        { class: "pp-stack pp-log-stack" },
        header,
        h("code", {
          class: "pp-path-line",
          text: this.tr("logPath", { path: this.logPath }),
          attrs: { dir: "ltr" },
        }),
        logBox,
      ),
    );
    if (text !== "" && logBox instanceof HTMLElement) {
      logBox.scrollTop = logBox.scrollHeight;
    }
  }

  // ------------------------------------------------------------------
  // Data scanning helpers
  // ------------------------------------------------------------------

  private async readUserConfMap(): Promise<Map<string, string>> {
    if (this.userConfPath === "") return new Map();
    return parseAssignments(await this.readFile(this.userConfPath));
  }

  private async readPlatformConfMap(): Promise<Map<string, string>> {
    if (this.home === "") return new Map();
    return parseAssignments(await this.readFile(`${this.home}/.config/PortProton.conf`));
  }

  private async getConfVar(key: string): Promise<string> {
    const fromFile = (await this.readUserConfMap()).get(key);
    if (fromFile !== undefined && fromFile !== "") return fromFile;
    if (!this.binaryPresent) return "";
    const result = await this.exec(["portproton", "cli", "--get-user-conf", key]);
    if (result.code !== 0) return "";
    return this.extractVarValue(result.out, key);
  }

  private extractVarValue(output: string, key: string): string {
    const lines = output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line !== "");
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      const line = lines[index] ?? "";
      const equals = line.indexOf("=");
      if (equals > 0 && line.slice(0, equals).trim() === key) {
        return stripQuotes(line.slice(equals + 1));
      }
      if (
        equals < 0 &&
        !line.includes(" ") &&
        /^[A-Za-z0-9._+-]+$/.test(line)
      ) {
        return line;
      }
    }
    return "";
  }

  private async readActiveWine(): Promise<string> {
    const value = await this.getConfVar("PW_WINE_USE");
    if (value !== "") return value;
    const platform = (await this.readPlatformConfMap()).get("PW_WINE_USE");
    if (platform !== undefined && platform !== "") return platform;
    return DEFAULT_WINE;
  }

  private async listDirs(dir: string): Promise<{ name: string; sizeKb: number }[]> {
    if (dir === "" || this.home === "") return [];
    const output = await this.runRaw([
      "sh",
      "-c",
      `if [ -d ${shq(dir)} ]; then du -sk -- ${shq(dir)}/*/ 2>/dev/null; fi`,
    ]);
    const entries: { name: string; sizeKb: number }[] = [];
    for (const line of output.split(/\r?\n/)) {
      const match = /^(\d+)\s+(.+?)[/\\]?$/.exec(line.trim());
      if (match === null) continue;
      const sizeKb = Number.parseInt(match[1] ?? "0", 10);
      const path = match[2] ?? "";
      const name = baseName(path);
      if (name === "" || name === "." || name === "..") continue;
      if (name.endsWith(".tmp") || name.endsWith(".old")) continue;
      entries.push({ name, sizeKb: Number.isFinite(sizeKb) ? sizeKb : 0 });
    }
    return entries.sort((left, right) => left.name.localeCompare(right.name));
  }

  private async scanPpdbGames(): Promise<PpdbGame[]> {
    if (this.ppRoot === "") return [];
    const output = await this.runRaw([
      "sh",
      "-c",
      `find ${shq(this.ppRoot)} -maxdepth 2 -type f -name '*.ppdb' -exec sh -c 'for f do printf "%s" "$f" | base64 | tr -d "\\n"; printf "\\n"; done' sh {} + 2>/dev/null`,
    ]);
    const seen = new Set<string>();
    const games: PpdbGame[] = [];
    for (const line of output.split(/\r?\n/)) {
      const encoded = line.trim();
      if (encoded === "") continue;
      let ppdbPath = "";
      try {
        ppdbPath = decodeBase64Utf8(encoded);
      } catch {
        continue;
      }
      if (!ppdbPath.endsWith(".ppdb")) continue;
      const exePath = ppdbPath.slice(0, -5);
      if (!GAME_EXT.test(exePath)) continue;
      if (seen.has(exePath)) continue;
      seen.add(exePath);
      games.push({
        exePath,
        ppdbPath,
        name: stripExtension(baseName(exePath)),
      });
      if (games.length >= 300) break;
    }
    return games.sort((left, right) => left.name.localeCompare(right.name));
  }

  private async scanPresets(): Promise<PresetEntry[]> {
    if (this.presetRoot === "") return [];
    const output = await this.runRaw([
      "sh",
      "-c",
      [
        `root=${shq(this.presetRoot)}`,
        'if [ -d "$root" ]; then',
        '  find "$root" -maxdepth 1 -type f -exec sh -c \'for f do printf "%s" "$f" | base64 | tr -d "\\n"; printf "\\n"; done\' sh {} + 2>/dev/null',
        'elif [ -f "$root" ]; then',
        '  printf "%s" "$root" | base64 | tr -d "\\n"; printf "\\n"',
        "fi",
      ].join("\n"),
    ]);
    const presets: PresetEntry[] = [];
    for (const line of output.split(/\r?\n/)) {
      const encoded = line.trim();
      if (encoded === "") continue;
      let path = "";
      try {
        path = decodeBase64Utf8(encoded);
      } catch {
        continue;
      }
      const name = baseName(path);
      if (name === "" || name.includes("/") || CONTROL_RE.test(name)) continue;
      presets.push({ name, path });
    }
    return presets
      .sort((left, right) => left.name.localeCompare(right.name))
      .slice(0, 300);
  }

  private async readFile(path: string): Promise<string> {
    if (path === "") return "";
    return this.runRaw(["sh", "-c", `cat -- ${shq(path)} 2>/dev/null || true`]);
  }

  private async exists(path: string): Promise<boolean> {
    if (path === "") return false;
    const output = await this.runRaw([
      "sh",
      "-c",
      `[ -e ${shq(path)} ] && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  private async isDirectory(path: string): Promise<boolean> {
    if (path === "") return false;
    const output = await this.runRaw([
      "sh",
      "-c",
      `[ -d ${shq(path)} ] && printf yes || printf no`,
    ]);
    return output.trim() === "yes";
  }

  // ------------------------------------------------------------------
  // Jobs
  // ------------------------------------------------------------------

  private async runDetached(
    argv: string[],
    title: string,
    kind: JobKind,
  ): Promise<void> {
    if (this.options.launch !== undefined) {
      try {
        this.options.launch(argv);
        this.addTransientJob(title, kind);
        return;
      } catch {
        // Fall back to a tracked background job below.
      }
    }
    await this.startJob({ title, kind, script: shJoin(argv) });
  }

  private addTransientJob(title: string, kind: JobKind): void {
    const id = `job-${++this.jobSeq}`;
    const job: Job = {
      id,
      title,
      kind,
      statusPath: "",
      progressPath: "",
      pidPath: "",
      logPath: "",
      startedAt: Date.now(),
      transientMs: 2600,
      total: 0,
      bytes: 0,
      phase: "started",
      percent: 0,
      finished: false,
      code: 0,
      logTail: "",
      notifyOnDone: false,
    };
    this.jobs.push(job);
    this.renderJobs();
    this.ensureJobsTimer();
  }

  private async startJob(spec: {
    title: string;
    kind: JobKind;
    script: string;
    progressFile?: string;
    total?: number;
    notifyOnDone?: boolean;
    onDone?: (code: number) => void;
  }): Promise<Job | null> {
    if (this.cacheDir === "") return null;
    const id = `job-${++this.jobSeq}`;
    const dir = `${this.cacheDir}/jobs/${id}`;
    const statusPath = `${dir}/status`;
    const progressPath = spec.progressFile ?? `${dir}/progress`;
    const pidPath = `${dir}/pid`;
    const logPath = `${dir}/log`;
    const scriptPath = `${dir}/job.sh`;
    const script = [
      "#!/bin/sh",
      `STATUS=${shq(statusPath)}`,
      `PROGRESS=${shq(progressPath)}`,
      `PIDFILE=${shq(pidPath)}`,
      spec.script,
      "",
    ].join("\n");
    const written = await this.writeFile(scriptPath, script);
    if (!written) {
      this.options.notify(this.tr("jobFailed"));
      return null;
    }
    const inner = `sh ${shq(scriptPath)} >> ${shq(logPath)} 2>&1 < /dev/null; printf 'exit=%s\\n' "$?" >> ${shq(statusPath)}`;
    const detach = `if command -v setsid >/dev/null 2>&1; then nohup setsid sh -c ${shq(inner)} >/dev/null 2>&1 < /dev/null & else nohup sh -c ${shq(inner)} >/dev/null 2>&1 < /dev/null & fi`;
    const start = [
      `mkdir -p -- ${shq(dir)}`,
      `: > ${shq(statusPath)}`,
      `: > ${shq(logPath)}`,
      `${detach}; printf '%s' "$!" > ${shq(pidPath)}; printf '%s' "$!"`,
    ].join("; ");
    const output = await this.runRaw(["sh", "-c", start]);
    const pid = output.trim();
    if (!/^\d+$/.test(pid)) {
      this.options.notify(this.tr("jobFailed"));
      return null;
    }
    const job: Job = {
      id,
      title: spec.title,
      kind: spec.kind,
      statusPath,
      progressPath,
      pidPath,
      logPath,
      startedAt: Date.now(),
      transientMs: 0,
      total: spec.total ?? 0,
      bytes: 0,
      phase: "",
      percent: 0,
      finished: false,
      code: 0,
      logTail: "",
      notifyOnDone: spec.notifyOnDone === true,
      onDone: spec.onDone,
    };
    this.jobs.push(job);
    this.renderJobs();
    this.ensureJobsTimer();
    return job;
  }

  private isJobActive(kind: JobKind): boolean {
    return this.jobs.some((job) => job.kind === kind && !job.finished);
  }

  private ensureJobsTimer(): void {
    if (this.jobsTimer !== null) return;
    this.jobsTimer = window.setInterval(() => void this.tickJobs(), 700);
  }

  private stopJobsTimer(): void {
    if (this.jobsTimer === null) return;
    window.clearInterval(this.jobsTimer);
    this.jobsTimer = null;
  }

  private async tickJobs(): Promise<void> {
    if (this.jobsTicking) return;
    if (!this.root.isConnected) {
      this.stopJobsTimer();
      return;
    }
    if (this.jobs.length === 0) {
      this.stopJobsTimer();
      return;
    }
    if (this.jobs.every((job) => job.finished)) {
      this.stopJobsTimer();
      return;
    }
    this.jobsTicking = true;
    try {
      await Promise.all(
        this.jobs
          .filter((job) => !job.finished)
          .map((job) => this.pollJob(job)),
      );
    } finally {
      this.jobsTicking = false;
    }
    for (const job of this.jobs) {
      const view = this.jobViews.get(job.id);
      if (view !== undefined) this.updateJobView(job, view);
    }
    if (this.jobs.length === 0) this.stopJobsTimer();
  }

  private async pollJob(job: Job): Promise<void> {
    if (job.finished) return;
    if (job.transientMs > 0) {
      if (Date.now() - job.startedAt >= job.transientMs) {
        await this.finishJob(job, 0);
      }
      return;
    }
    const script = [
      `STATUS=${shq(job.statusPath)}`,
      `PIDFILE=${shq(job.pidPath)}`,
      `PROGRESS=${shq(job.progressPath)}`,
      "printf '__PP_STATUS__\\n'",
      'cat "$STATUS" 2>/dev/null || true',
      "printf '__PP_ALIVE__'",
      'pid=$(cat "$PIDFILE" 2>/dev/null || true)',
      'if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then printf 1; else printf 0; fi',
      "printf '\\n__PP_BYTES__'",
      'if [ -f "$PROGRESS" ]; then stat -c %s "$PROGRESS" 2>/dev/null || printf 0; else printf 0; fi',
      "printf '\\n'",
    ].join("\n");
    const output = await this.runRaw(["sh", "-c", script]);
    if (job.finished) return;
    const status = /__PP_STATUS__\n([\s\S]*?)__PP_ALIVE__/.exec(output)?.[1] ?? "";
    const alive = /__PP_ALIVE__([01])/.exec(output)?.[1] === "1";
    const bytesText = /__PP_BYTES__(\d+)/.exec(output)?.[1] ?? "0";
    const bytes = Number.parseInt(bytesText, 10);
    if (Number.isFinite(bytes)) job.bytes = bytes;
    const phase = /(?:^|\n)phase=([A-Za-z0-9_-]+)/.exec(status)?.[1];
    if (phase !== undefined) job.phase = phase;
    const exit = /(?:^|\n)exit=(-?\d+)/.exec(status);
    if (exit !== null) {
      await this.finishJob(job, Number.parseInt(exit[1] ?? "-1", 10));
      return;
    }
    if (!alive) {
      if (Date.now() - job.startedAt < 2500 && status.trim() === "") return;
      await this.finishJob(job, -1);
    }
  }

  private async finishJob(job: Job, code: number): Promise<void> {
    if (job.finished) return;
    job.finished = true;
    job.code = code;
    job.percent = 100;
    if (code !== 0 && job.logPath !== "") {
      job.logTail = (
        await this.runRaw(["sh", "-c", `tail -n 8 -- ${shq(job.logPath)} 2>/dev/null`])
      ).trim();
    }
    const view = this.jobViews.get(job.id);
    if (view !== undefined) this.updateJobView(job, view);
    if (code === 0) {
      if (job.notifyOnDone) {
        this.options.notify(`${job.title}: ${this.tr("jobDone")}`);
      }
      window.setTimeout(() => this.removeJob(job.id), 6500);
    } else if (job.onDone === undefined) {
      const detail = job.logTail
        .split(/\r?\n/)
        .filter((line) => line.trim() !== "")
        .slice(-2)
        .join(" ");
      this.options.notify(
        `${job.title}: ${this.tr("jobFailed")}${detail !== "" ? ` — ${detail}` : ""}`,
      );
    }
    try {
      job.onDone?.(code);
    } catch {
      // A callback must not take the job loop down.
    }
  }

  private removeJob(id: string): void {
    this.jobs = this.jobs.filter((job) => job.id !== id);
    const view = this.jobViews.get(id);
    if (view !== undefined) {
      view.root.remove();
      this.jobViews.delete(id);
    }
    if (this.jobs.length === 0) {
      this.jobsDock.hidden = true;
      this.jobsDock.replaceChildren();
      this.jobViews.clear();
      this.stopJobsTimer();
      return;
    }
    this.updateJobDockVisibility();
  }

  private updateJobDockVisibility(): void {
    this.jobsDock.hidden = this.jobs.length === 0;
  }

  private renderJobs(): void {
    this.updateJobDockVisibility();
    if (this.jobs.length === 0) {
      this.jobsDock.replaceChildren();
      this.jobViews.clear();
      return;
    }
    const live = new Set(this.jobs.map((job) => job.id));
    for (const [id, view] of this.jobViews) {
      if (!live.has(id)) {
        view.root.remove();
        this.jobViews.delete(id);
      }
    }
    for (const job of this.jobs) {
      let view = this.jobViews.get(job.id);
      if (view === undefined) {
        view = this.createJobView(job);
        this.jobViews.set(job.id, view);
        this.jobsDock.append(view.root);
      }
      this.updateJobView(job, view);
    }
  }

  private createJobView(job: Job): JobView {
    const fill = h("i");
    const bar = h("div", { class: "pp-job-bar" }, fill);
    const status = h("span", { class: "pp-job-status" });
    const meta = h("span", { class: "pp-job-meta" });
    const close = h(
      "button",
      {
        class: "pp-job-close",
        attrs: {
          type: "button",
          title: this.tr("jobHide"),
          "aria-label": this.tr("jobHide"),
        },
        on: { click: () => this.removeJob(job.id) },
      },
      icon("close", 11),
    ) as HTMLButtonElement;
    close.hidden = true;
    const root = h(
      "div",
      { class: `pp-job pp-job-${job.kind}` },
      h(
        "div",
        { class: "pp-job-head" },
        h("span", { class: "pp-job-title", text: job.title, attrs: { title: job.title } }),
        close,
      ),
      bar,
      h("div", { class: "pp-job-line" }, status, meta),
    );
    return { root, fill, bar, status, meta, close };
  }

  private updateJobView(job: Job, view: JobView): void {
    const percent = this.jobPercent(job);
    const extracting =
      job.phase === "extract" ||
      (job.kind === "install" && job.bytes === 0 && job.total > 0 && !job.finished);
    const indeterminate =
      !job.finished &&
      (extracting ||
        (job.kind === "install" && job.total <= 0) ||
        (job.kind !== "install" && job.kind !== "download"));
    view.root.classList.toggle("done", job.finished && job.code === 0);
    view.root.classList.toggle("failed", job.finished && job.code !== 0);
    view.root.classList.toggle("active", !job.finished);
    view.bar.classList.toggle("indeterminate", indeterminate);
    view.fill.style.width = indeterminate ? "36%" : `${percent}%`;
    let statusText = this.tr("jobRunning");
    if (job.finished) {
      statusText = job.code === 0 ? this.tr("jobDone") : this.tr("jobFailed");
    } else if (job.phase === "download") {
      statusText = this.tr("downloading");
    } else if (job.phase === "extract") {
      statusText = this.tr("extracting");
    } else if (job.transientMs > 0) {
      statusText = this.tr("jobStarted");
    }
    view.status.textContent = statusText;
    view.status.title =
      job.finished && job.code !== 0
        ? `${this.tr("jobExit", { code: job.code })}\n${job.logTail}`
        : "";
    if (job.kind === "install" && job.total > 0) {
      view.meta.textContent = job.finished
        ? formatBytes(job.total)
        : `${formatBytes(job.bytes)} / ${formatBytes(job.total)} · ${percent}%`;
    } else if (job.bytes > 0) {
      view.meta.textContent = formatBytes(job.bytes);
    } else {
      view.meta.textContent = "";
    }
    view.close.hidden = !job.finished;
  }

  private jobPercent(job: Job): number {
    if (job.finished) return 100;
    if (job.kind === "install" && job.total > 0) {
      return Math.max(2, Math.min(97, Math.round((job.bytes / job.total) * 100)));
    }
    if (job.transientMs > 0) {
      const ratio = (Date.now() - job.startedAt) / job.transientMs;
      return Math.max(6, Math.min(94, Math.round(ratio * 100)));
    }
    return 0;
  }

  private async writeFile(path: string, content: string): Promise<boolean> {
    if (this.cacheDir === "" || path === "") return false;
    const parent = dirName(path);
    const encoded = base64Utf8(content);
    const output = await this.runRaw([
      "sh",
      "-c",
      `mkdir -p -- ${shq(parent)} && printf %s ${shq(encoded)} | base64 -d > ${shq(path)} && printf ok`,
    ]);
    return output.trim().endsWith("ok");
  }

  private async exec(argv: string[]): Promise<{ out: string; code: number }> {
    if (argv.length === 0) return { out: "", code: -1 };
    const output = await this.runRaw([
      "sh",
      "-c",
      `${shJoin(argv)} 2>&1; printf '\\n${EXIT_MARKER}%s\\n' "$?"`,
    ]);
    const marker = output.lastIndexOf(EXIT_MARKER);
    if (marker < 0) return { out: output.trim(), code: -1 };
    const code = Number.parseInt(output.slice(marker + EXIT_MARKER.length).trim(), 10);
    return {
      out: output.slice(0, marker).trim(),
      code: Number.isFinite(code) ? code : -1,
    };
  }

  private async runRaw(argv: string[]): Promise<string> {
    try {
      return await this.options.run(argv);
    } catch {
      return "";
    }
  }
}
