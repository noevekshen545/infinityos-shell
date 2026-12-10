/**
 * Shell constructor data model.
 *
 * The builder is deliberately model-first: every element on the canvas is a
 * serialisable node with a stable id.  The DOM is only a projection of this
 * tree, which keeps drag/drop, undo and the property inspector predictable
 * even while the real shell re-renders around us.
 */

export type ScNodeType =
  | "desktop"
  | "panel"
  | "dock"
  | "free"
  | "row"
  | "column"
  | "grid"
  | "button"
  | "label"
  | "spacer"
  | "separator"
  | "slider"
  | "popover"
  | "launcher";

export type ScStyle = {
  background?: string;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
  backgroundRepeat?: string;
  backgroundBlendMode?: string;
  color?: string;
  borderColor?: string;
  borderWidth?: number;
  borderStyle?: string;
  radius?: number;
  radiusTopLeft?: number;
  radiusTopRight?: number;
  radiusBottomRight?: number;
  radiusBottomLeft?: number;
  padding?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  margin?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  gap?: number;
  rowGap?: number;
  columnGap?: number;
  display?: string;
  position?: string;
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  zIndex?: number;
  flexDirection?: string;
  flexWrap?: string;
  justifyContent?: string;
  alignItems?: string;
  alignContent?: string;
  justifyItems?: string;
  alignSelf?: string;
  flexGrow?: number;
  flexShrink?: number;
  flexBasis?: string;
  order?: number;
  gridTemplateColumns?: string;
  gridTemplateRows?: string;
  gridAutoFlow?: string;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  maxWidth?: number;
  maxHeight?: number;
  aspectRatio?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  lineHeight?: number;
  letterSpacing?: number;
  textAlign?: string;
  textTransform?: string;
  whiteSpace?: string;
  textOverflow?: string;
  overflowWrap?: string;
  overflow?: string;
  overflowX?: string;
  overflowY?: string;
  opacity?: number;
  blur?: number;
  shadow?: string;
  textShadow?: string;
  filter?: string;
  transform?: string;
  transition?: string;
  cursor?: string;
  mixBlendMode?: string;
  /** Raw declarations appended to the node's inline style. */
  extra?: string;
};

export type ScProps = Record<string, string | number | boolean>;

export type ScNode = {
  id: string;
  type: ScNodeType;
  name: string;
  kind?: string;
  text?: string;
  icon?: string;
  /** Preview-only script executed by the constructor's Interact mode. */
  script?: string;
  style: ScStyle;
  props: ScProps;
  children: ScNode[];
  x?: number;
  y?: number;
  locked?: boolean;
  hidden?: boolean;
};

export type ScDisplay = {
  width: number;
  height: number;
  name: string;
};

/**
 * Presentation settings that a constructor lock-screen theme can apply to the
 * real lock screen.  The keys intentionally mirror Settings so a saved theme
 * can be spread into the settings store without a translation table.
 */
export type ScLockSettings = {
  lockBackground: "wallpaper" | "dark" | "accent";
  lockBlur: number;
  lockDim: number;
  lockLayout: "center" | "split";
  lockShowClock: boolean;
  lockShowDate: boolean;
  lockShowUser: boolean;
  lockShowAvatar: boolean;
  lockClockSeconds: boolean;
  lockShowWidgets: boolean;
  lockShowActions: boolean;
  lockShowNotifications: boolean;
};

export const DEFAULT_LOCK_SETTINGS: ScLockSettings = {
  lockBackground: "wallpaper",
  lockBlur: 28,
  lockDim: 30,
  lockLayout: "center",
  lockShowClock: true,
  lockShowDate: true,
  lockShowUser: true,
  lockShowAvatar: true,
  lockClockSeconds: true,
  lockShowWidgets: true,
  lockShowActions: true,
  lockShowNotifications: true,
};

export const normaliseLockSettings = (raw: unknown): ScLockSettings => {
  const source = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const choice = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
    typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
  const bool = (value: unknown, fallback: boolean): boolean =>
    typeof value === "boolean" ? value : fallback;
  const number = (value: unknown, min: number, max: number, fallback: number): number =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(min, Math.min(max, Math.round(value)))
      : fallback;
  return {
    lockBackground: choice(source.lockBackground, ["wallpaper", "dark", "accent"] as const, DEFAULT_LOCK_SETTINGS.lockBackground),
    lockBlur: number(source.lockBlur, 0, 60, DEFAULT_LOCK_SETTINGS.lockBlur),
    lockDim: number(source.lockDim, 0, 80, DEFAULT_LOCK_SETTINGS.lockDim),
    lockLayout: choice(source.lockLayout, ["center", "split"] as const, DEFAULT_LOCK_SETTINGS.lockLayout),
    lockShowClock: bool(source.lockShowClock, DEFAULT_LOCK_SETTINGS.lockShowClock),
    lockShowDate: bool(source.lockShowDate, DEFAULT_LOCK_SETTINGS.lockShowDate),
    lockShowUser: bool(source.lockShowUser, DEFAULT_LOCK_SETTINGS.lockShowUser),
    lockShowAvatar: bool(source.lockShowAvatar, DEFAULT_LOCK_SETTINGS.lockShowAvatar),
    lockClockSeconds: bool(source.lockClockSeconds, DEFAULT_LOCK_SETTINGS.lockClockSeconds),
    lockShowWidgets: bool(source.lockShowWidgets, DEFAULT_LOCK_SETTINGS.lockShowWidgets),
    lockShowActions: bool(source.lockShowActions, DEFAULT_LOCK_SETTINGS.lockShowActions),
    lockShowNotifications: bool(source.lockShowNotifications, DEFAULT_LOCK_SETTINGS.lockShowNotifications),
  };
};

export type ScDoc = {
  version: 1;
  display: ScDisplay;
  root: ScNode;
  /** Which live surface this draft is designed for. */
  screen?: "shell" | "lock";
  /**
   * Output/display this shell layout targets. Empty or absent means the
   * legacy single-screen draft. Layouts are stored per output so a monitor
   * hotplug never overwrites another display's document.
   */
  output?: string;
  /** Presentation values saved with a lock-screen theme. */
  lock?: ScLockSettings;
};

export type ScLibraryItem = {
  key: string;
  nameRu: string;
  nameEn: string;
  icon: string;
  type: ScNodeType;
  descriptionRu: string;
  descriptionEn: string;
  create: () => ScNode;
};

export type ScLibraryGroup = {
  key: string;
  nameRu: string;
  nameEn: string;
  items: ScLibraryItem[];
};

export type ScTemplate = {
  key: string;
  nameRu: string;
  nameEn: string;
  descriptionRu: string;
  descriptionEn: string;
  icon: string;
  screen?: "shell" | "lock";
  create: () => ScDoc;
};

export const DEFAULT_DISPLAY: ScDisplay = { width: 1440, height: 900, name: "Laptop" };

let counter = 0;

export const nodeId = (prefix = "node"): string => {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}`;
};

export const cloneNode = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const createNode = (
  type: ScNodeType,
  name: string,
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
): ScNode => ({
  id: nodeId(type),
  type,
  name,
  props,
  style,
  children,
});

const panelStyle = (): ScStyle => ({
  height: 48,
  padding: 8,
  gap: 8,
  radius: 18,
  background: "rgba(9, 13, 22, 0.76)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.12)",
  borderWidth: 1,
  blur: 26,
});

const dockStyle = (): ScStyle => ({
  height: 66,
  padding: 9,
  gap: 7,
  radius: 24,
  background: "rgba(10, 14, 23, 0.72)",
  color: "#f4f7ff",
  borderColor: "rgba(255,255,255,0.16)",
  borderWidth: 1,
  blur: 34,
});

const widgetStyle: ScStyle = {
  width: 30,
  height: 30,
  radius: 9,
  padding: 5,
  gap: 5,
  background: "rgba(255,255,255,0.06)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
};

const popoverStyle: ScStyle = {
  width: 270,
  padding: 14,
  gap: 10,
  radius: 18,
  background: "rgba(8, 12, 20, 0.94)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.14)",
  borderWidth: 1,
  blur: 30,
  shadow: "0 20px 60px rgba(0,0,0,0.45)",
};

export const makeButton = (
  kind: string,
  name: string,
  iconName: string,
  action = "none",
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
): ScNode => {
  const value = createNode("button", name, { action, ...props }, { ...widgetStyle, ...style }, children);
  value.kind = kind;
  value.icon = iconName;
  return value;
};

export const makeLabel = (text: string, name = "Текст", style: ScStyle = {}): ScNode => {
  const value = createNode("label", name, {}, {
    padding: 4,
    gap: 2,
    color: "#eef2ff",
    fontSize: 11,
    fontWeight: 600,
    ...style,
  });
  value.text = text;
  return value;
};

const makeSeparator = (): ScNode => createNode("separator", "Разделитель", {}, {
  width: 1,
  height: 26,
  background: "rgba(255,255,255,0.16)",
  radius: 2,
});

export const makeSpacer = (): ScNode => {
  const value = createNode("spacer", "Распорка", {}, { width: 1 });
  value.props.flex = 1;
  return value;
};

const makeSlider = (label = "Громкость", value = 45): ScNode => {
  const slot = createNode("slider", label, { value }, {
    width: 190,
    height: 28,
    padding: 2,
    color: "#eef2ff",
  });
  if (label === "Громкость") slot.props.bind = "volume";
  else if (label === "Яркость") slot.props.bind = "brightness";
  else if (label === "Позиция") slot.props.bind = "media-position";
  slot.text = label;
  return slot;
};

const makePopover = (
  name: string,
  children: ScNode[],
  style: ScStyle = {},
  props: ScProps = {},
): ScNode => {
  const popover = createNode("popover", name, { anchor: "button", placement: "bottom", ...props }, {
    ...popoverStyle,
    ...style,
  });
  popover.children = children;
  return popover;
};

const makePopoverTitle = (text: string): ScNode =>
  makeLabel(text, "Заголовок", { fontSize: 16, fontWeight: 700, padding: 0 });

const makePopoverHint = (text: string): ScNode =>
  makeLabel(text, "Описание", { color: "rgba(255,255,255,0.55)", fontSize: 10, padding: 0 });

export const makeWifiPopover = (): ScNode =>
  makePopover("Wi-Fi", [
    makePopoverTitle("Wi-Fi"),
    makePopoverHint("HomeNet • подключено"),
    makeButton("toggle", "Wi-Fi", "wifi", "toggleWifi", { on: true }, { width: 48, height: 28, radius: 8 }),
  ], {}, { placement: "bottom" });

export const makeBluetoothPopover = (): ScNode =>
  makePopover("Bluetooth", [
    makePopoverTitle("Bluetooth"),
    makePopoverHint("Наушники Infinity Buds"),
    makeButton("toggle", "Bluetooth", "bluetooth", "toggleBluetooth", { on: false }, { width: 48, height: 28, radius: 8 }),
  ], { width: 260 });

export const makeVolumePopover = (): ScNode =>
  makePopover("Звук", [
    makePopoverTitle("Звук"),
    makeSlider("Громкость", 45),
    makeLabel("Выход: динамики", "Выход", { color: "rgba(255,255,255,0.5)", fontSize: 10, padding: 0 }),
  ], { width: 250 }, { placement: "bottom" });

export const makeNotificationsPopover = (): ScNode =>
  makePopover("Уведомления", [
    makePopoverTitle("Уведомления"),
    makeLabel("InfinityOS • резервная копия готова", "Уведомление", { color: "rgba(255,255,255,0.62)", fontSize: 10, padding: 0 }),
    makeLabel("Почта • 3 новых письма", "Уведомление", { color: "rgba(255,255,255,0.62)", fontSize: 10, padding: 0 }),
    makeButton("clear", "Очистить", "check", "none", {}, { width: 100, height: 28, radius: 8, fontSize: 10 }),
  ], { width: 300 }, { placement: "bottom" });

export const makeControlPopover = (): ScNode => {
  const grid = createNode("grid", "Быстрые действия", { columns: 3 }, { gap: 8, width: 290 });
  grid.children.push(
    makeButton("wifi", "Wi-Fi", "wifi", "toggleWifi", { on: true }, { width: 88, height: 44 }),
    makeButton("bluetooth", "Bluetooth", "bluetooth", "toggleBluetooth", { on: false }, { width: 88, height: 44 }),
    makeButton("theme", "Тема", "moon", "toggleTheme", { on: true }, { width: 88, height: 44 }),
    makeButton("dnd", "Не беспокоить", "moon", "toggleDnd", { on: false }, { width: 88, height: 44 }),
    makeButton("night", "Ночной свет", "sun", "toggleNightLight", { on: false }, { width: 88, height: 44 }),
    makeButton("settings", "Настройки", "settings", "openSettings", {}, { width: 88, height: 44 }),
  );
  return makePopover("Центр управления", [
    makePopoverTitle("Центр управления"),
    grid,
    makeSlider("Яркость", 68),
    makeSlider("Громкость", 45),
  ], { width: 330 }, { placement: "bottom" });
};

export const makeCalendarPopover = (): ScNode => {
  const grid = createNode("grid", "Календарь", { columns: 7 }, {
    gap: 4,
    width: 246,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
  });
  const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  for (const day of weekdays) {
    grid.children.push(makeLabel(day, "День недели", {
      width: 28,
      height: 18,
      padding: 0,
      fontSize: 8,
      color: "rgba(255,255,255,0.4)",
      fontWeight: 600,
    }));
  }
  for (let day = 1; day <= 30; day += 1) {
    const cell = makeLabel(String(day), `День ${day}`, {
      width: 28,
      height: 24,
      padding: 0,
      fontSize: 9,
      fontWeight: day === 30 ? 800 : 500,
      background: day === 30 ? "rgba(122,162,255,0.32)" : "transparent",
      color: day === 30 ? "#ffffff" : "rgba(255,255,255,0.66)",
      radius: 7,
    });
    grid.children.push(cell);
  }
  return makePopover("Календарь", [
    makePopoverTitle("Ноябрь 2026"),
    grid,
  ], { width: 268 }, { placement: "bottom" });
};

export const makeMediaPopover = (): ScNode => {
  const controls = createNode("row", "Управление", {}, {
    gap: 8,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
    width: 240,
  });
  controls.children.push(
    makeButton("media", "Предыдущий", "previous", "mediaPrev", {}, { width: 36, height: 36 }),
    makeButton("media", "Играть", "play", "mediaPlay", {}, { width: 44, height: 44, radius: 22 }),
    makeButton("media", "Следующий", "next", "mediaNext", {}, { width: 36, height: 36 }),
  );
  return makePopover("Медиа", [
    makePopoverTitle("Сейчас играет"),
    makeLabel("Infinity Dreams", "Трек", { fontSize: 13, fontWeight: 700, padding: 0 }),
    makeLabel("Nova Waves", "Исполнитель", { fontSize: 10, color: "rgba(255,255,255,0.52)", padding: 0 }),
    makeSlider("Позиция", 34),
    controls,
  ], { width: 300 }, { placement: "bottom" });
};

export const makePowerPopover = (): ScNode =>
  makePopover("Питание", [
    makePopoverTitle("Завершение работы"),
    makeButton("power", "Заблокировать", "lock", "lock", {}, { width: 210, height: 34, radius: 10, fontSize: 11 }),
    makeButton("power", "Перезагрузить", "restart", "restart", {}, { width: 210, height: 34, radius: 10, fontSize: 11 }),
    makeButton("power", "Выключить", "power", "power", {}, { width: 210, height: 34, radius: 10, fontSize: 11 }),
  ], { width: 238 }, { placement: "top" });

const makeBrand = (): ScNode => {
  const value = makeButton(
    "brand",
    "InfinityOS",
    "infinity",
    "openLauncher",
    { showLabel: true },
    { width: 108, height: 28, background: "transparent", borderWidth: 0, gap: 7, fontSize: 11.5 },
  );
  value.text = "InfinityOS";
  return value;
};

const makeWorkspaces = (): ScNode => {
  const value = createNode("label", "Рабочий стол 1", {}, {
    width: 30,
    height: 26,
    padding: 3,
    radius: 8,
    background: "rgba(255,255,255,0.1)",
    color: "#eef2ff",
    fontSize: 10,
    fontWeight: 700,
  });
  value.text = "1";
  value.props.bind = "workspace";
  return value;
};

const makeClock = (): ScNode => {
  const value = makeLabel("12:30", "Часы", {
    width: 54,
    height: 28,
    padding: 4,
    radius: 8,
    background: "rgba(255,255,255,0.06)",
    fontSize: 11,
    fontWeight: 700,
  });
  value.props.bind = "clock";
  return value;
};

const makeDate = (): ScNode => {
  const value = makeLabel("Пн, 30 ноября", "Дата", {
    width: 110,
    height: 28,
    padding: 4,
    fontSize: 10,
    color: "rgba(238,242,255,0.6)",
  });
  value.props.bind = "date";
  return value;
};

const makeActiveTitle = (): ScNode => {
  const value = makeLabel("Infinity — рабочий стол", "Заголовок окна", {
    width: 180,
    height: 28,
    padding: 4,
    color: "rgba(238,242,255,0.74)",
    fontSize: 10,
    fontWeight: 500,
  });
  value.props.bind = "title";
  return value;
};

const makeAppButton = (name: string, iconName: string): ScNode => {
  const app = makeButton("app", name, iconName, "openApp", {}, {
    width: 30,
    height: 30,
    radius: 9,
    background: "rgba(255,255,255,0.045)",
  });
  app.props.app = name;
  app.text = name;
  return app;
};

/**
 * An editable launcher sheet.  It lives in the layout tree like a popover, so
 * the user can freeze it in Edit mode and restyle every tile instead of losing
 * the preview as soon as Interact is switched off.
 */
export const makeLauncherOverlay = (): ScNode => {
  const launcher = createNode(
    "launcher",
    "Лаунчер",
    { title: "Все приложения" },
    {
      width: 620,
      padding: 20,
      gap: 14,
      radius: 26,
      background: "rgba(8, 12, 20, 0.96)",
      color: "#eef2ff",
      borderColor: "rgba(255,255,255,0.16)",
      borderWidth: 1,
      blur: 32,
      shadow: "0 30px 90px rgba(0,0,0,0.55)",
    },
  );
  const header = createNode("row", "Шапка лаунчера", {}, {
    gap: 10,
    alignItems: "center",
    justifyContent: "space-between",
    background: "transparent",
    borderWidth: 0,
    padding: 0,
  });
  const titleBox = createNode("column", "Название", {}, {
    gap: 2,
    background: "transparent",
    borderWidth: 0,
    padding: 0,
  });
  const title = makeLabel("Все приложения", "Заголовок лаунчера", {
    fontSize: 16,
    fontWeight: 700,
    color: "#f4f7ff",
  });
  const subtitle = makeLabel("InfinityOS · предпросмотр", "Подпись лаунчера", {
    fontSize: 10,
    fontWeight: 500,
    color: "rgba(226,234,255,0.56)",
  });
  titleBox.children.push(title, subtitle);
  const close = makeButton("launcher-close", "Закрыть лаунчер", "close", "closeOverlays", {}, {
    ...widgetStyle,
    width: 32,
    height: 32,
    background: "rgba(255,255,255,0.06)",
  });
  header.children.push(titleBox, makeSpacer(), close);

  const search = makeLabel("Поиск приложений", "Строка поиска", {
    width: 580,
    height: 40,
    padding: 12,
    radius: 12,
    background: "rgba(255,255,255,0.06)",
    borderColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    color: "rgba(230,236,255,0.62)",
    fontSize: 12,
    fontWeight: 500,
  });
  search.kind = "search";
  const grid = createNode("grid", "Приложения", { title: "Сетка приложений" }, {
    gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
    gap: 8,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
  });
  const apps: readonly [string, string][] = [
    ["Файлы", "doc"],
    ["Терминал", "terminal"],
    ["Настройки", "settings"],
    ["Браузер", "globe"],
    ["Заметки", "doc"],
    ["Магазин", "apps"],
    ["Музыка", "volume"],
    ["Загрузки", "download"],
    ["Календарь", "calendar"],
    ["Калькулятор", "calculator"],
    ["Монитор", "activity"],
    ["Помощник", "spark"],
  ];
  for (const [name, glyph] of apps) {
    const opensPopover = name === "Музыка" || name === "Календарь";
    const tile = makeButton(
      "launcher-app",
      name,
      glyph,
      opensPopover ? "openPopover" : "openApp",
      opensPopover ? { showLabel: true } : { app: name, showLabel: true },
      {
        width: 86,
        height: 74,
        radius: 14,
        padding: 8,
        gap: 6,
        background: "rgba(255,255,255,0.055)",
        borderColor: "rgba(255,255,255,0.08)",
        borderWidth: 1,
        flexDirection: "column",
        fontSize: 11,
        fontWeight: 600,
      },
      name === "Музыка"
        ? [makeMediaPopover()]
        : name === "Календарь"
          ? [makeCalendarPopover()]
          : undefined,
    );
    tile.text = name;
    grid.children.push(tile);
  }
  const footer = makeLabel("Плитки открывают приложения", "Подсказка", {
    color: "rgba(220,228,250,0.46)",
    fontSize: 10,
    fontWeight: 500,
    textAlign: "center",
  });
  launcher.children.push(header, search, grid, footer);
  return launcher;
};

const makePanel = (position: "top" | "bottom" | "left" | "right" = "top", children?: ScNode[]): ScNode => {
  const value = createNode("panel", "Панель", { position, align: "start" }, panelStyle());
  if (position === "left" || position === "right") {
    value.style.width = 46;
    value.style.height = undefined;
  }
  value.children = children ?? [
    makeBrand(),
    makeWorkspaces(),
    makeSpacer(),
    makeActiveTitle(),
    makeClock(),
    makeButton("wifi", "Wi-Fi", "wifi", "openPopover", { on: true }, widgetStyle, [makeWifiPopover()]),
    makeButton("volume", "Звук", "volume", "openPopover", {}, widgetStyle, [makeVolumePopover()]),
    makeButton("battery", "Батарея", "battery", "none", { percent: 76 }, { ...widgetStyle, width: 52 }),
    makeButton("notifications", "Уведомления", "bell", "openPopover", { count: 3 }, { ...widgetStyle, width: 40 }, [makeNotificationsPopover()]),
    makeButton("control", "Центр управления", "grid", "openPopover", {}, widgetStyle, [makeControlPopover()]),
  ];
  return value;
};

const makeDock = (position: "bottom" | "left" | "right" = "bottom", children?: ScNode[]): ScNode => {
  const value = createNode("dock", "Док", { position, align: "center" }, dockStyle());
  if (position === "left" || position === "right") {
    value.style.width = 66;
    value.style.height = undefined;
  }
  value.children = children ?? [
    makeButton("launcher", "Все приложения", "apps", "openLauncher", {}, { ...widgetStyle, width: 46, height: 46, radius: 14, background: "rgba(255,141,107,0.13)", color: "#ffb39d" }, [makeLauncherOverlay()]),
    makeAppButton("Terminal", "terminal"),
    makeAppButton("Browser", "globe"),
    makeAppButton("Files", "folder"),
    makeSeparator(),
    makeButton("settings", "Настройки", "settings", "openSettings", {}, { ...widgetStyle, width: 46, height: 46, radius: 14 }),
  ];
  return value;
};

const makeFreeArea = (x = 120, y = 150): ScNode => {
  const value = createNode("free", "Свободная область", {}, {
    width: 320,
    height: 180,
    padding: 0,
    radius: 16,
    background: "rgba(255,255,255,0.025)",
    borderColor: "rgba(122,162,255,0.22)",
    borderWidth: 1,
  });
  value.x = x;
  value.y = y;
  return value;
};

export const makeLibraryItemDoc = (key: string, x = 120, y = 150): ScNode | null => {
  switch (key) {
    case "panel-top":
      return makePanel("top");
    case "panel-bottom":
      return makePanel("bottom");
    case "panel-left":
      return makePanel("left", [
        makeBrand(),
        makeWorkspaces(),
        makeSpacer(),
        makeClock(),
        makeButton("wifi", "Wi-Fi", "wifi", "openPopover", { on: true }, widgetStyle, [makeWifiPopover()]),
        makeButton("volume", "Звук", "volume", "openPopover", {}, widgetStyle, [makeVolumePopover()]),
      ]);
    case "panel-right":
      return makePanel("right", [
        makeBrand(),
        makeSpacer(),
        makeButton("notifications", "Уведомления", "bell", "openPopover", { count: 3 }, widgetStyle, [makeNotificationsPopover()]),
        makeButton("control", "Центр управления", "grid", "openPopover", {}, widgetStyle, [makeControlPopover()]),
      ]);
    case "dock-bottom":
      return makeDock("bottom");
    case "dock-left":
      return makeDock("left");
    case "dock-right":
      return makeDock("right");
    case "row": {
      const value = createNode("row", "Строка", {}, { padding: 8, gap: 8, radius: 14, background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)", borderWidth: 1 });
      value.x = x;
      value.y = y;
      return value;
    }
    case "column": {
      const value = createNode("column", "Колонка", {}, { padding: 8, gap: 8, radius: 14, background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)", borderWidth: 1 });
      value.x = x;
      value.y = y;
      return value;
    }
    case "grid": {
      const value = createNode("grid", "Сетка", { columns: 3 }, { padding: 8, gap: 8, radius: 14, width: 220, background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.08)", borderWidth: 1 });
      value.x = x;
      value.y = y;
      return value;
    }
    case "free":
      return makeFreeArea(x, y);
    case "wifi":
      return makeButton("wifi", "Wi-Fi", "wifi", "openPopover", { on: true }, widgetStyle, [makeWifiPopover()]);
    case "bluetooth":
      return makeButton("bluetooth", "Bluetooth", "bluetooth", "openPopover", { on: false, showLabel: false }, widgetStyle, [makeBluetoothPopover()]);
    case "volume":
      return makeButton("volume", "Звук", "volume", "openPopover", {}, widgetStyle, [makeVolumePopover()]);
    case "brightness":
      return makeButton("brightness", "Яркость", "sun", "none", { percent: 60 }, widgetStyle);
    case "battery":
      return makeButton("battery", "Батарея", "battery", "none", { percent: 76 }, { ...widgetStyle, width: 54 });
    case "notifications":
      return makeButton("notifications", "Уведомления", "bell", "openPopover", { count: 3 }, widgetStyle, [makeNotificationsPopover()]);
    case "control":
      return makeButton("control", "Центр управления", "grid", "openPopover", {}, widgetStyle, [makeControlPopover()]);
    case "calendar":
      return makeButton("calendar", "Календарь", "calendar", "openPopover", {}, widgetStyle, [makeCalendarPopover()]);
    case "media":
      return makeButton("media", "Медиа", "play", "openPopover", {}, widgetStyle, [makeMediaPopover()]);
    case "theme":
      return makeButton("theme", "Тема", "moon", "toggleTheme", { on: true }, widgetStyle);
    case "dnd":
      return makeButton("dnd", "Не беспокоить", "moon", "toggleDnd", { on: false }, widgetStyle);
    case "night":
      return makeButton("night", "Ночной свет", "sun", "toggleNightLight", { on: false }, widgetStyle);
    case "lock":
      return makeButton("lock", "Блокировка", "lock", "lock", {}, widgetStyle);
    case "power":
      return makeButton("power", "Питание", "power", "openPopover", {}, widgetStyle, [makePowerPopover()]);
    case "screenshot":
      return makeButton("screenshot", "Снимок экрана", "crop", "screenshot", {}, widgetStyle);
    case "launcher":
      return makeButton("launcher", "Лаунчер", "apps", "openLauncher", {}, widgetStyle, [makeLauncherOverlay()]);
    case "launcher-overlay":
      return makeLauncherOverlay();
    case "search":
      return makeButton("search", "Поиск", "search", "openLauncher", {}, widgetStyle);
    case "app":
      return makeAppButton("Приложение", "apps");
    case "workspaces":
      return makeWorkspaces();
    case "clock":
      return makeClock();
    case "date":
      return makeDate();
    case "weather": {
      const weather = makeLabel("☀ —°", "Погода", {
        width: 62,
        height: 28,
        padding: 4,
        radius: 8,
        background: "rgba(255,255,255,0.05)",
        fontSize: 10,
        fontWeight: 700,
      });
      weather.props.bind = "weather";
      return weather;
    }
    case "title":
      return makeActiveTitle();
    case "label":
      return makeLabel("Новая надпись", "Надпись");
    case "separator":
      return makeSeparator();
    case "spacer":
      return makeSpacer();
    case "slider":
      return makeSlider("Громкость", 45);
    case "window-controls": {
      const row = createNode("row", "Кнопки окна", {}, {
        gap: 4,
        padding: 0,
        background: "transparent",
        borderWidth: 0,
        width: 82,
      });
      row.children.push(
        makeButton("window", "Закрыть", "close", "none", {}, { width: 24, height: 24, radius: 6, padding: 4 }),
        makeButton("window", "Свернуть", "minus", "none", {}, { width: 24, height: 24, radius: 6, padding: 4 }),
        makeButton("window", "Развернуть", "maximize", "none", {}, { width: 24, height: 24, radius: 6, padding: 4 }),
      );
      return row;
    }
    case "popover-wifi":
    case "popover":
      return makeWifiPopover();
    case "popover-bluetooth":
      return makeBluetoothPopover();
    case "popover-volume":
      return makeVolumePopover();
    case "popover-notifications":
      return makeNotificationsPopover();
    case "popover-control":
      return makeControlPopover();
    case "popover-calendar":
      return makeCalendarPopover();
    case "popover-media":
      return makeMediaPopover();
    case "popover-power":
      return makePowerPopover();
    default:
      return null;
  }
};

const group = (
  key: string,
  nameRu: string,
  nameEn: string,
  items: ScLibraryItem[],
): ScLibraryGroup => ({ key, nameRu, nameEn, items });

const item = (
  key: string,
  nameRu: string,
  nameEn: string,
  iconName: string,
  type: ScNodeType,
  descriptionRu: string,
  descriptionEn: string,
): ScLibraryItem => ({
  key,
  nameRu,
  nameEn,
  icon: iconName,
  type,
  descriptionRu,
  descriptionEn,
  create: () => makeLibraryItemDoc(key) ?? makeLabel(nameRu),
});

export const LIBRARY: readonly ScLibraryGroup[] = [
  group("panels", "Панели", "Panels", [
    item("panel-top", "Верхняя панель", "Top panel", "panelLeft", "panel", "Панель сверху с часами и статусом", "Top bar with clock and status"),
    item("panel-bottom", "Нижняя панель", "Bottom panel", "panelLeft", "panel", "Нижняя панель в стиле taskbar", "Bottom taskbar-style panel"),
    item("panel-left", "Панель слева", "Left panel", "columns", "panel", "Вертикальная панель слева", "Vertical left panel"),
    item("panel-right", "Панель справа", "Right panel", "columns", "panel", "Вертикальная панель справа", "Vertical right panel"),
    item("dock-bottom", "Док снизу", "Bottom dock", "apps", "dock", "Плавающий док с приложениями", "Floating application dock"),
    item("dock-left", "Док слева", "Left dock", "columns", "dock", "Вертикальный док слева", "Vertical dock on the left"),
    item("dock-right", "Док справа", "Right dock", "columns", "dock", "Вертикальный док справа", "Vertical dock on the right"),
  ]),
  group("containers", "Контейнеры", "Containers", [
    item("row", "Строка", "Row", "columns", "row", "Гибкая горизонтальная группа", "Flexible horizontal group"),
    item("column", "Колонка", "Column", "menu", "column", "Вертикальная группа", "Vertical group"),
    item("grid", "Сетка", "Grid", "grid", "grid", "Сетка для плиток и быстрых действий", "Grid for tiles and quick actions"),
    item("free", "Свободная область", "Free area", "layers", "free", "Холст со свободным размещением", "Canvas with free placement"),
    item("spacer", "Распорка", "Spacer", "swap", "spacer", "Растягивает элементы по краям", "Pushes items apart"),
    item("separator", "Разделитель", "Separator", "minus", "separator", "Визуальный разделитель", "Visual separator"),
  ]),
  group("controls", "Кнопки и данные", "Buttons & data", [
    item("wifi", "Wi-Fi", "Wi-Fi", "wifi", "button", "Кнопка Wi-Fi с готовым поповером", "Wi-Fi button with a ready popover"),
    item("bluetooth", "Bluetooth", "Bluetooth", "bluetooth", "button", "Переключатель Bluetooth", "Bluetooth toggle"),
    item("volume", "Звук", "Volume", "volume", "button", "Кнопка громкости с поповером", "Volume button with popover"),
    item("brightness", "Яркость", "Brightness", "sun", "button", "Индикатор яркости", "Brightness indicator"),
    item("battery", "Батарея", "Battery", "battery", "button", "Процент заряда", "Battery percentage"),
    item("notifications", "Уведомления", "Notifications", "bell", "button", "Центр уведомлений", "Notification center"),
    item("control", "Центр управления", "Control center", "grid", "button", "Сетка быстрых настроек", "Quick settings grid"),
    item("calendar", "Календарь", "Calendar", "calendar", "button", "Календарь с поповером", "Calendar with popover"),
    item("media", "Медиа", "Media", "play", "button", "Плеер с поповером", "Media player popover"),
    item("theme", "Тема", "Theme", "moon", "button", "Переключение темы", "Theme switcher"),
    item("dnd", "Не беспокоить", "Do not disturb", "moon", "button", "Режим тишины", "Do not disturb toggle"),
    item("night", "Ночной свет", "Night light", "sun", "button", "Тёплый фильтр экрана", "Warm screen filter"),
    item("lock", "Блокировка", "Lock", "lock", "button", "Кнопка блокировки", "Lock button"),
    item("power", "Питание", "Power", "power", "button", "Меню питания", "Power menu"),
    item("screenshot", "Снимок экрана", "Screenshot", "crop", "button", "Сделать снимок", "Take a screenshot"),
    item("launcher", "Лаунчер", "Launcher", "apps", "button", "Кнопка всех приложений с редактируемым меню", "All applications button with an editable menu"),
    item("launcher-overlay", "Меню лаунчера", "Launcher menu", "apps", "launcher", "Готовое меню приложений для кнопки", "Ready application menu for a button"),
    item("search", "Поиск", "Search", "search", "button", "Открыть поиск", "Open search"),
    item("app", "Приложение", "Application", "apps", "button", "Иконка приложения для дока", "App icon for the dock"),
    item("workspaces", "Рабочий стол", "Workspace", "layers", "label", "Номер рабочего стола", "Workspace number"),
    item("clock", "Часы", "Clock", "clock", "label", "Время в панели", "Clock for the panel"),
    item("date", "Дата", "Date", "calendar", "label", "Дата в панели", "Date for the panel"),
    item("weather", "Погода", "Weather", "cloud", "label", "Температура и условия", "Temperature and conditions"),
    item("title", "Заголовок", "Title", "text", "label", "Активное окно или приложение", "Active window or app"),
    item("label", "Надпись", "Label", "text", "label", "Свободный текст", "Free text"),
    item("slider", "Слайдер", "Slider", "volume", "slider", "Громкость или другой уровень", "Volume or another level"),
    item("window-controls", "Кнопки окна", "Window controls", "close", "row", "Свернуть, развернуть, закрыть", "Minimize, maximize, close"),
  ]),
  group("popovers", "Поповеры", "Popovers", [
    item("popover-wifi", "Поповер Wi-Fi", "Wi-Fi popover", "wifi", "popover", "Готовое окно Wi-Fi", "Ready Wi-Fi sheet"),
    item("popover-bluetooth", "Поповер Bluetooth", "Bluetooth popover", "bluetooth", "popover", "Список устройств", "Device list"),
    item("popover-volume", "Поповер звука", "Volume popover", "volume", "popover", "Громкость и выход", "Volume and output"),
    item("popover-notifications", "Поповер уведомлений", "Notifications popover", "bell", "popover", "Центр уведомлений", "Notification center"),
    item("popover-control", "Центр управления", "Control center", "grid", "popover", "Сетка быстрых настроек", "Quick settings grid"),
    item("popover-calendar", "Поповер календаря", "Calendar popover", "calendar", "popover", "Месяц и даты", "Month and dates"),
    item("popover-media", "Поповер медиа", "Media popover", "play", "popover", "Плеер и управление", "Player and controls"),
    item("popover-power", "Меню питания", "Power menu", "power", "popover", "Завершение работы", "Session actions"),
  ]),
];

export const TEMPLATES: readonly ScTemplate[] = [
  {
    key: "default",
    nameRu: "Infinity",
    nameEn: "Infinity",
    descriptionRu: "Базовая панель и плавающий док",
    descriptionEn: "Default panel and floating dock",
    icon: "infinity",
    create: () => createDefaultDoc(),
  },
  {
    key: "notch",
    nameRu: "Notch Island",
    nameEn: "Notch Island",
    descriptionRu: "Компактный остров и стеклянный док",
    descriptionEn: "Compact island and glass shelf",
    icon: "monitor",
    create: () => createTemplateDoc("notch"),
  },
  {
    key: "macos",
    nameRu: "macOS",
    nameEn: "macOS",
    descriptionRu: "Тонкое меню сверху и док",
    descriptionEn: "Thin top menu and dock",
    icon: "terminal",
    create: () => createTemplateDoc("macos"),
  },
  {
    key: "windows",
    nameRu: "Windows 11",
    nameEn: "Windows 11",
    descriptionRu: "Нижняя панель по центру",
    descriptionEn: "Centered bottom taskbar",
    icon: "grid",
    create: () => createTemplateDoc("windows"),
  },
  {
    key: "kde",
    nameRu: "KDE Plasma",
    nameEn: "KDE Plasma",
    descriptionRu: "Плотная нижняя панель",
    descriptionEn: "Dense bottom panel",
    icon: "settings",
    create: () => createTemplateDoc("kde"),
  },
  {
    key: "blank",
    nameRu: "Чистый холст",
    nameEn: "Blank canvas",
    descriptionRu: "Пустой рабочий стол без панелей",
    descriptionEn: "Empty desktop without panels",
    icon: "layers",
    create: () => createBlankDoc(),
  },
];

export const createBlankDoc = (): ScDoc => ({
  version: 1,
  display: { ...DEFAULT_DISPLAY },
  root: {
    id: nodeId("desktop"),
    type: "desktop",
    name: "Рабочий стол",
    style: {},
    props: {},
    children: [],
  },
});

export const createDefaultDoc = (): ScDoc => ({
  version: 1,
  display: { ...DEFAULT_DISPLAY },
  root: {
    id: nodeId("desktop"),
    type: "desktop",
    name: "Рабочий стол",
    style: {},
    props: {},
    children: [makePanel("top"), makeDock("bottom")],
  },
});

export const createTemplateDoc = (key: string): ScDoc => {
  if (key === "blank") return createBlankDoc();
  if (key === "notch") {
    const doc = createDefaultDoc();
    const root = doc.root;
    const panel = root.children.find((child) => child.type === "panel");
    if (panel !== undefined) {
      panel.name = "Notch";
      panel.props.position = "top";
      panel.style.height = 44;
      panel.style.padding = 6;
      panel.style.radius = 18;
      panel.style.background = "rgba(4,5,8,0.96)";
      panel.style.borderColor = "rgba(255,255,255,0.08)";
      panel.style.width = 720;
      panel.children = [
        makeBrand(),
        makeSpacer(),
        makeClock(),
        makeButton("battery", "Батарея", "battery", "none", { percent: 76 }, { ...widgetStyle, width: 44 }),
        makeButton("notifications", "Уведомления", "bell", "openPopover", { count: 2 }, { ...widgetStyle, width: 36 }, [makeNotificationsPopover()]),
        makeButton("control", "Центр управления", "grid", "openPopover", {}, { ...widgetStyle, width: 36 }, [makeControlPopover()]),
      ];
    }
    const dock = root.children.find((child) => child.type === "dock");
    if (dock !== undefined) {
      dock.style.height = 74;
      dock.style.radius = 26;
      dock.style.background = "rgba(10,10,16,0.82)";
      dock.style.borderColor = "rgba(255,141,107,0.24)";
      for (const child of dock.children) {
        if (child.type === "button") child.style.color = "#ffb39d";
      }
    }
    return doc;
  }
  if (key === "macos") {
    const doc = createDefaultDoc();
    const panel = doc.root.children.find((child) => child.type === "panel");
    if (panel !== undefined) {
      panel.children = [
        makeBrand(),
        makeActiveTitle(),
        makeLabel("Файл   Правка   Вид   Окно", "Меню", { width: 220, height: 26, padding: 3, fontSize: 10, color: "rgba(255,255,255,0.62)" }),
        makeSpacer(),
        makeButton("wifi", "Wi-Fi", "wifi", "openPopover", { on: true }, { ...widgetStyle, width: 30 }, [makeWifiPopover()]),
        makeButton("battery", "Батарея", "battery", "none", { percent: 82 }, { ...widgetStyle, width: 42 }),
        makeClock(),
        makeButton("control", "Центр управления", "grid", "openPopover", {}, { ...widgetStyle, width: 32 }, [makeControlPopover()]),
      ];
      panel.style.height = 36;
      panel.style.padding = 2;
      panel.style.radius = 0;
      panel.style.background = "rgba(12,14,22,0.54)";
    }
    return doc;
  }
  if (key === "windows") {
    const doc = createDefaultDoc();
    const panel = doc.root.children.find((child) => child.type === "panel");
    if (panel !== undefined) {
      panel.props.position = "bottom";
      panel.style.height = 48;
      panel.style.radius = 0;
      panel.style.background = "rgba(15,18,26,0.9)";
      panel.children = [
        makeBrand(),
        makeButton("launcher", "Лаунчер", "apps", "openLauncher", {}, { ...widgetStyle, width: 32, height: 32 }, [makeLauncherOverlay()]),
        makeButton("search", "Поиск", "search", "openLauncher", {}, { ...widgetStyle, width: 32, height: 32 }),
        makeAppButton("Terminal", "terminal"),
        makeAppButton("Browser", "globe"),
        makeAppButton("Files", "folder"),
        makeSpacer(),
        makeButton("wifi", "Wi-Fi", "wifi", "openPopover", { on: true }, { ...widgetStyle, width: 30 }, [makeWifiPopover()]),
        makeButton("volume", "Звук", "volume", "openPopover", {}, { ...widgetStyle, width: 30 }, [makeVolumePopover()]),
        makeClock(),
        makeButton("notifications", "Уведомления", "bell", "openPopover", { count: 4 }, { ...widgetStyle, width: 32 }, [makeNotificationsPopover()]),
      ];
    }
    doc.root.children = doc.root.children.filter((child) => child.type !== "dock");
    return doc;
  }
  if (key === "kde") {
    const doc = createDefaultDoc();
    const panel = doc.root.children.find((child) => child.type === "panel");
    if (panel !== undefined) {
      panel.props.position = "bottom";
      panel.style.height = 48;
      panel.style.radius = 0;
      panel.style.background = "rgba(18,20,27,0.92)";
      panel.children = [
        makeButton("launcher", "Меню", "apps", "openLauncher", {}, { ...widgetStyle, width: 34, height: 30 }, [makeLauncherOverlay()]),
        makeAppButton("Terminal", "terminal"),
        makeAppButton("Browser", "globe"),
        makeAppButton("Files", "folder"),
        makeSpacer(),
        makeButton("wifi", "Сеть", "wifi", "openPopover", { on: true }, { ...widgetStyle, width: 34, height: 30 }, [makeWifiPopover()]),
        makeButton("volume", "Звук", "volume", "openPopover", {}, { ...widgetStyle, width: 34, height: 30 }, [makeVolumePopover()]),
        makeButton("battery", "Батарея", "battery", "none", { percent: 64 }, { ...widgetStyle, width: 40, height: 30 }),
        makeClock(),
      ];
    }
    doc.root.children = doc.root.children.filter((child) => child.type !== "dock");
    return doc;
  }
  return createDefaultDoc();
};

export const findNode = (root: ScNode, id: string): ScNode | null => {
  if (root.id === id) return root;
  for (const child of root.children) {
    const found = findNode(child, id);
    if (found !== null) return found;
  }
  return null;
};

export const findParent = (root: ScNode, id: string): ScNode | null => {
  for (const child of root.children) {
    if (child.id === id) return root;
    const found = findParent(child, id);
    if (found !== null) return found;
  }
  return null;
};

export const requireNode = (root: ScNode, id: string): ScNode => {
  const found = findNode(root, id);
  if (found === null) throw new Error(`Unknown shell-constructor node: ${id}`);
  return found;
};

export const nodePath = (root: ScNode, id: string): ScNode[] => {
  if (root.id === id) return [root];
  for (const child of root.children) {
    const path = nodePath(child, id);
    if (path.length > 0) return [root, ...path];
  }
  return [];
};

export const removeNode = (root: ScNode, id: string): ScNode | null => {
  const index = root.children.findIndex((child) => child.id === id);
  if (index >= 0) return root.children.splice(index, 1)[0] ?? null;
  for (const child of root.children) {
    const found = removeNode(child, id);
    if (found !== null) return found;
  }
  return null;
};

export const isDescendant = (root: ScNode, parentId: string, childId: string): boolean => {
  if (parentId === childId) return true;
  const parent = findNode(root, parentId);
  if (parent === null) return false;
  return findNode(parent, childId) !== null;
};

const FLOW_TYPES: readonly ScNodeType[] = ["desktop", "panel", "dock", "row", "column", "grid", "free", "popover", "launcher"];

export const canContain = (node: ScNode): boolean => FLOW_TYPES.includes(node.type);

export const canAccept = (parent: ScNode, child: ScNode): boolean => {
  if (parent.type === "button") return child.type === "popover" || child.type === "launcher";
  if (!canContain(parent)) return false;
  if (child.type === "desktop") return false;
  if ((child.type === "panel" || child.type === "dock") && parent.type !== "desktop") return false;
  if (parent.type === "popover" && (child.type === "panel" || child.type === "dock")) return false;
  if (parent.type === "launcher" && (child.type === "panel" || child.type === "dock")) return false;
  return true;
};

export const insertNode = (
  root: ScNode,
  parentId: string,
  child: ScNode,
  index?: number,
): boolean => {
  const parent = findNode(root, parentId);
  if (parent === null || !canAccept(parent, child)) return false;
  if (parent.type !== "desktop" && parent.type !== "free") {
    delete child.x;
    delete child.y;
  }
  const at = index === undefined ? parent.children.length : Math.max(0, Math.min(index, parent.children.length));
  parent.children.splice(at, 0, child);
  return true;
};

export const moveNode = (
  root: ScNode,
  id: string,
  parentId: string,
  index?: number,
): boolean => {
  if (id === root.id || id === parentId) return false;
  const parent = findNode(root, parentId);
  if (parent === null || !canAccept(parent, findNode(root, id) ?? parent)) return false;
  if (isDescendant(root, id, parentId)) return false;
  const existingParent = findParent(root, id);
  if (existingParent === null) return false;
  const from = existingParent.children.findIndex((child) => child.id === id);
  const original = existingParent.children[from];
  if (original === undefined) return false;
  if (!canAccept(parent, original)) return false;
  let at = index === undefined ? parent.children.length : Math.max(0, Math.min(index, parent.children.length));
  if (existingParent === parent && from < at) at -= 1;
  existingParent.children.splice(from, 1);
  if (parent.type !== "desktop" && parent.type !== "free") {
    delete original.x;
    delete original.y;
  }
  parent.children.splice(at, 0, original);
  return true;
};

export const regenerateIds = (node: ScNode): void => {
  node.id = nodeId(node.type);
  for (const child of node.children) regenerateIds(child);
};

export const duplicateNode = (node: ScNode): ScNode => {
  const copy = cloneNode(node);
  regenerateIds(copy);
  const baseName = copy.name.replace(/\s+\d+$/, "");
  copy.name = `${baseName} 2`;
  return copy;
};

export const nodeCount = (node: ScNode): number =>
  1 + node.children.reduce((sum, child) => sum + nodeCount(child), 0);

export const descendantCount = (node: ScNode): number => nodeCount(node) - 1;

export const walkNodes = (node: ScNode, visit: (child: ScNode) => void): void => {
  visit(node);
  for (const child of node.children) walkNodes(child, visit);
};

export const nodeLabel = (node: ScNode): string => {
  if (node.type === "popover") return node.name;
  return node.name.trim() === "" ? node.type : node.name;
};

export const nodeIconName = (node: ScNode): string => {
  if (node.icon !== undefined && node.icon !== "") return node.icon;
  switch (node.type) {
    case "panel":
      return "panelLeft";
    case "dock":
      return "apps";
    case "row":
      return "columns";
    case "column":
      return "menu";
    case "grid":
      return "grid";
    case "free":
      return "layers";
    case "label":
      return "text";
    case "slider":
      return "volume";
    case "popover":
      return "layers";
    case "launcher":
      return "apps";
    case "separator":
      return "minus";
    case "spacer":
      return "swap";
    default:
      return "dot";
  }
};

const STYLE_STRING_KEYS: readonly (keyof ScStyle)[] = [
  "background",
  "backgroundImage",
  "backgroundSize",
  "backgroundPosition",
  "backgroundRepeat",
  "backgroundBlendMode",
  "color",
  "borderColor",
  "borderStyle",
  "display",
  "position",
  "flexDirection",
  "flexWrap",
  "justifyContent",
  "alignItems",
  "alignContent",
  "justifyItems",
  "alignSelf",
  "flexBasis",
  "gridTemplateColumns",
  "gridTemplateRows",
  "gridAutoFlow",
  "aspectRatio",
  "fontFamily",
  "textAlign",
  "textTransform",
  "whiteSpace",
  "textOverflow",
  "overflowWrap",
  "overflow",
  "overflowX",
  "overflowY",
  "shadow",
  "textShadow",
  "filter",
  "transform",
  "transition",
  "cursor",
  "mixBlendMode",
  "extra",
];

const STYLE_NUMBER_KEYS: readonly (keyof ScStyle)[] = [
  "borderWidth",
  "radius",
  "radiusTopLeft",
  "radiusTopRight",
  "radiusBottomRight",
  "radiusBottomLeft",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "gap",
  "rowGap",
  "columnGap",
  "top",
  "right",
  "bottom",
  "left",
  "zIndex",
  "flexGrow",
  "flexShrink",
  "order",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "letterSpacing",
  "opacity",
  "blur",
];

const normaliseStyle = (raw: unknown): ScStyle => {
  if (raw === null || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  const style: Record<string, unknown> = {};
  for (const key of STYLE_STRING_KEYS) {
    const value = source[String(key)];
    if (typeof value === "string") style[String(key)] = value.slice(0, 8000);
  }
  for (const key of STYLE_NUMBER_KEYS) {
    const value = source[String(key)];
    if (typeof value === "number" && Number.isFinite(value)) {
      style[String(key)] = Math.max(-1_000_000, Math.min(1_000_000, value));
    }
  }
  return style as ScStyle;
};

const normaliseProps = (raw: unknown): ScProps => {
  if (raw === null || typeof raw !== "object") return {};
  const props: ScProps = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 120)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (typeof value === "string") props[key.slice(0, 80)] = value.slice(0, 2000);
    else if (typeof value === "number" && Number.isFinite(value)) props[key.slice(0, 80)] = value;
    else if (typeof value === "boolean") props[key.slice(0, 80)] = value;
  }
  return props;
};

export const sanitiseDoc = (raw: unknown): ScDoc | null => {
  if (raw === null || typeof raw !== "object") return null;
  const value = raw as Partial<ScDoc>;
  if (value.version !== 1 || value.root === null || typeof value.root !== "object") return null;
  const display = value.display;
  const normalisedDisplay: ScDisplay =
    display !== undefined &&
    typeof display === "object" &&
    Number.isFinite(display.width) &&
    Number.isFinite(display.height)
      ? {
          width: Math.max(320, Math.min(4096, Math.round(display.width))),
          height: Math.max(240, Math.min(2160, Math.round(display.height))),
          name: typeof display.name === "string" ? display.name.slice(0, 60) : "Display",
        }
      : { ...DEFAULT_DISPLAY };
  const seenIds = new Set<string>();
  const normaliseNode = (input: unknown, depth: number): ScNode | null => {
    if (depth > 32 || input === null || typeof input !== "object") return null;
    const candidate = input as Partial<ScNode>;
    if (
      typeof candidate.id !== "string" ||
      typeof candidate.type !== "string" ||
      typeof candidate.name !== "string" ||
      !Array.isArray(candidate.children)
    ) {
      return null;
    }
    const type = candidate.type as ScNodeType;
    if (!["desktop", "panel", "dock", "free", "row", "column", "grid", "button", "label", "spacer", "separator", "slider", "popover", "launcher"].includes(type)) {
      return null;
    }
    let id = candidate.id.slice(0, 120).trim();
    if (id === "" || seenIds.has(id)) id = nodeId(type);
    seenIds.add(id);
    const children: ScNode[] = [];
    for (const child of candidate.children.slice(0, 300)) {
      const normalised = normaliseNode(child, depth + 1);
      if (normalised !== null) children.push(normalised);
    }
    const normalised: ScNode = {
      id,
      type,
      name: candidate.name.slice(0, 120),
      kind: typeof candidate.kind === "string" ? candidate.kind.slice(0, 80) : undefined,
      text: typeof candidate.text === "string" ? candidate.text.slice(0, 500) : undefined,
      icon: typeof candidate.icon === "string" ? candidate.icon.slice(0, 80) : undefined,
      script: typeof candidate.script === "string" ? candidate.script.slice(0, 8000) : undefined,
      style: normaliseStyle(candidate.style),
      props: normaliseProps(candidate.props),
      children: [],
      x: typeof candidate.x === "number" && Number.isFinite(candidate.x) ? candidate.x : undefined,
      y: typeof candidate.y === "number" && Number.isFinite(candidate.y) ? candidate.y : undefined,
      locked: candidate.locked === true,
      hidden: candidate.hidden === true,
    };
    normalised.children = children.filter((child) => canAccept(normalised, child));
    return normalised;
  };
  const root = normaliseNode(value.root, 0);
  if (root === null || root.type !== "desktop") return null;
  const doc: ScDoc = { version: 1, display: normalisedDisplay, root };
  if (typeof value.output === "string" && value.output.trim() !== "") {
    doc.output = value.output.trim().slice(0, 120);
  }
  if (value.screen === "lock") {
    doc.screen = "lock";
    doc.lock = normaliseLockSettings(value.lock);
  }
  return doc;
};

export const parseDoc = sanitiseDoc;

export const serialiseDoc = (doc: ScDoc): string => JSON.stringify(doc, null, 2);

/** The safe action registry exposed by the constructor. */
export const ACTIONS: readonly { value: string; nameRu: string; nameEn: string }[] = [
  { value: "none", nameRu: "Без действия", nameEn: "No action" },
  { value: "runScript", nameRu: "Выполнить JS-скрипт", nameEn: "Run JS script" },
  { value: "openPopover", nameRu: "Открыть поповер", nameEn: "Open popover" },
  { value: "togglePopover", nameRu: "Переключить поповер", nameEn: "Toggle popover" },
  { value: "toggleWifi", nameRu: "Wi-Fi вкл/выкл", nameEn: "Toggle Wi-Fi" },
  { value: "toggleBluetooth", nameRu: "Bluetooth вкл/выкл", nameEn: "Toggle Bluetooth" },
  { value: "toggleTheme", nameRu: "Сменить тему", nameEn: "Toggle theme" },
  { value: "toggleDnd", nameRu: "Не беспокоить", nameEn: "Toggle DND" },
  { value: "toggleNightLight", nameRu: "Ночной свет", nameEn: "Toggle night light" },
  { value: "openLauncher", nameRu: "Открыть лаунчер", nameEn: "Open launcher" },
  { value: "closeOverlays", nameRu: "Закрыть меню и поповеры", nameEn: "Close menus and popovers" },
  { value: "openSettings", nameRu: "Открыть настройки", nameEn: "Open settings" },
  { value: "openApp", nameRu: "Открыть приложение", nameEn: "Open app" },
  { value: "lock", nameRu: "Заблокировать", nameEn: "Lock session" },
  { value: "restart", nameRu: "Перезагрузить", nameEn: "Restart" },
  { value: "power", nameRu: "Выключить", nameEn: "Power off" },
  { value: "screenshot", nameRu: "Снимок экрана", nameEn: "Screenshot" },
  { value: "mediaPlay", nameRu: "Играть / пауза", nameEn: "Play / pause" },
  { value: "mediaNext", nameRu: "Следующий трек", nameEn: "Next track" },
  { value: "mediaPrev", nameRu: "Предыдущий трек", nameEn: "Previous track" },
];

export const BINDINGS: readonly { value: string; nameRu: string; nameEn: string }[] = [
  { value: "", nameRu: "Статический текст", nameEn: "Static text" },
  { value: "clock", nameRu: "Время", nameEn: "Clock" },
  { value: "date", nameRu: "Дата", nameEn: "Date" },
  { value: "battery", nameRu: "Заряд", nameEn: "Battery" },
  { value: "volume", nameRu: "Громкость", nameEn: "Volume" },
  { value: "wifi-ssid", nameRu: "Имя Wi-Fi", nameEn: "Wi-Fi SSID" },
  { value: "notifications", nameRu: "Уведомления", nameEn: "Notifications" },
  { value: "media-title", nameRu: "Трек", nameEn: "Track" },
  { value: "title", nameRu: "Активное окно", nameEn: "Active window" },
  { value: "workspace", nameRu: "Рабочий стол", nameEn: "Workspace" },
  { value: "weather", nameRu: "Погода", nameEn: "Weather" },
];

export const CONDITIONS: readonly { value: string; nameRu: string; nameEn: string }[] = [
  { value: "", nameRu: "Всегда", nameEn: "Always" },
  { value: "wifi", nameRu: "Wi-Fi включён", nameEn: "Wi-Fi is on" },
  { value: "bluetooth", nameRu: "Bluetooth включён", nameEn: "Bluetooth is on" },
  { value: "media", nameRu: "Играет медиа", nameEn: "Media is playing" },
  { value: "notifications", nameRu: "Есть уведомления", nameEn: "Has notifications" },
  { value: "battery-low", nameRu: "Низкий заряд", nameEn: "Battery is low" },
  { value: "charging", nameRu: "На зарядке", nameEn: "Is charging" },
];

/** Popular icon names from dom.ts, offered in the icon picker. */
export const ICON_NAMES: readonly string[] = [
  "activity", "apps", "arrowDown", "arrowUp", "battery", "bell", "bluetooth",
  "calculator", "calendar", "camera", "check", "chevronDown", "chevronLeft",
  "chevronRight", "chevronUp", "chip", "clock", "close", "cloud", "code",
  "columns", "crop", "database", "doc", "dot", "download", "droplet", "ethernet",
  "eye", "eyeOff", "file", "folder", "gauge", "globe", "grid", "home", "infinity",
  "info", "keyboard", "layers", "lock", "logout", "mail", "maximize", "menu",
  "mic", "minus", "monitor", "moon", "more", "next", "panelLeft", "pause",
  "pin", "pinOff", "play", "plus", "pointer", "power", "previous", "printer",
  "refresh", "restart", "restore", "search", "settings", "shield", "shutdown",
  "spark", "star", "stop", "sun", "swap", "tag", "terminal", "text",
  "thermometer", "trash", "tray", "type", "upload", "user", "volume",
  "volumeMuted", "warning", "wifi", "wifiOff", "wind",
];
