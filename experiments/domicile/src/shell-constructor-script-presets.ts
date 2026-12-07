/**
 * Ready-to-insert JavaScript templates for widget actions in the shell
 * constructor.
 *
 * The snippets are meant for the preview-only "Interact" runner. They may use
 * the injected `api`, the read-only `state` snapshot and the current `node`
 * only; DOM, storage and network globals are deliberately avoided. Messages in
 * the snippets are short English defaults and can be edited after insertion.
 */

export type ScriptPresetGroupId =
  | "notifications"
  | "toggles"
  | "popovers"
  | "variables"
  | "conditions"
  | "actions"
  | "diagnostics";

export type ScriptPresetGroup = {
  id: ScriptPresetGroupId;
  nameRu: string;
  nameEn: string;
};

export type ScriptPreset = {
  id: string;
  group: ScriptPresetGroupId;
  nameRu: string;
  nameEn: string;
  descriptionRu: string;
  descriptionEn: string;
  code: string;
};

const lines = (...parts: string[]): string => parts.join("\n");

export const SCRIPT_PRESET_GROUPS: readonly ScriptPresetGroup[] = [
  {
    id: "notifications",
    nameRu: "Уведомления",
    nameEn: "Notifications",
  },
  {
    id: "toggles",
    nameRu: "Переключатели",
    nameEn: "Toggles",
  },
  {
    id: "popovers",
    nameRu: "Поповеры",
    nameEn: "Popovers",
  },
  {
    id: "variables",
    nameRu: "Переменные и счётчики",
    nameEn: "Variables and counters",
  },
  {
    id: "conditions",
    nameRu: "Условия",
    nameEn: "Conditions",
  },
  {
    id: "actions",
    nameRu: "Приложения и действия",
    nameEn: "Apps and actions",
  },
  {
    id: "diagnostics",
    nameRu: "Отладка",
    nameEn: "Diagnostics",
  },
];

export const SCRIPT_PRESETS: readonly ScriptPreset[] = [
  {
    id: "notify-widget-name",
    group: "notifications",
    nameRu: "Быстрое уведомление",
    nameEn: "Quick notification",
    descriptionRu: "Показывает уведомление с именем текущего узла.",
    descriptionEn: "Shows a notification with the current node name.",
    code: lines(
      'const label = node.name || "widget";',
      'api.notify("Hello from " + label);',
    ),
  },
  {
    id: "notify-delayed",
    group: "notifications",
    nameRu: "Уведомление с задержкой",
    nameEn: "Delayed notification",
    descriptionRu: "Показывает уведомление сразу, а второе — через 2 секунды.",
    descriptionEn: "Shows one notification now and another after two seconds.",
    code: lines(
      'api.notify("Waiting 2 seconds...");',
      'api.after(2000, () => api.notify("Delayed notification"));',
    ),
  },
  {
    id: "notify-random-tip",
    group: "notifications",
    nameRu: "Случайный совет",
    nameEn: "Random tip",
    descriptionRu: "Выбирает один из советов и показывает его.",
    descriptionEn: "Picks one of several tips and shows it.",
    code: lines(
      'const tips = ["Try the launcher", "Pin your favourite widgets", "Use scripts for quick actions"];',
      "const tip = tips[Math.floor(Math.random() * tips.length)];",
      "api.notify(tip);",
    ),
  },
  {
    id: "notify-greeting",
    group: "notifications",
    nameRu: "Приветствие по времени",
    nameEn: "Time-based greeting",
    descriptionRu: "Здоровается в зависимости от текущего часа.",
    descriptionEn: "Greets the user depending on the current hour.",
    code: lines(
      "const hour = new Date().getHours();",
      'const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";',
      "api.notify(greeting);",
    ),
  },
  {
    id: "toggle-wifi",
    group: "toggles",
    nameRu: "Переключить Wi-Fi",
    nameEn: "Toggle Wi-Fi",
    descriptionRu: "Включает или выключает Wi-Fi в симуляции.",
    descriptionEn: "Turns Wi-Fi on or off in the simulation.",
    code: lines(
      "api.toggleWifi();",
      'api.notify("Wi-Fi toggled");',
    ),
  },
  {
    id: "toggle-bluetooth",
    group: "toggles",
    nameRu: "Переключить Bluetooth",
    nameEn: "Toggle Bluetooth",
    descriptionRu: "Включает или выключает Bluetooth в симуляции.",
    descriptionEn: "Turns Bluetooth on or off in the simulation.",
    code: lines(
      "api.toggleBluetooth();",
      'api.notify("Bluetooth toggled");',
    ),
  },
  {
    id: "toggle-theme",
    group: "toggles",
    nameRu: "Сменить тему",
    nameEn: "Toggle theme",
    descriptionRu: "Переключает светлую и тёмную тему.",
    descriptionEn: "Switches between the light and dark theme.",
    code: lines(
      "api.toggleTheme();",
      'api.notify("Theme switched");',
    ),
  },
  {
    id: "toggle-dnd",
    group: "toggles",
    nameRu: "Переключить DND",
    nameEn: "Toggle do not disturb",
    descriptionRu: "Включает или выключает режим «Не беспокоить».",
    descriptionEn: "Turns do not disturb mode on or off.",
    code: lines(
      "api.toggleDnd();",
      'api.notify("Do not disturb toggled");',
    ),
  },
  {
    id: "toggle-night-light",
    group: "toggles",
    nameRu: "Переключить ночной свет",
    nameEn: "Toggle night light",
    descriptionRu: "Включает или выключает ночной свет.",
    descriptionEn: "Turns the night light on or off.",
    code: lines(
      "api.toggleNightLight();",
      'api.notify("Night light toggled");',
    ),
  },
  {
    id: "popover-open",
    group: "popovers",
    nameRu: "Открыть поповер",
    nameEn: "Open popover",
    descriptionRu: "Открывает поповер, привязанный к текущему узлу.",
    descriptionEn: "Opens the popover attached to the current node.",
    code: "api.openPopover();",
  },
  {
    id: "popover-close",
    group: "popovers",
    nameRu: "Закрыть поповер",
    nameEn: "Close popover",
    descriptionRu: "Закрывает поповер текущего узла.",
    descriptionEn: "Closes the current node popover.",
    code: "api.closePopover();",
  },
  {
    id: "popover-toggle",
    group: "popovers",
    nameRu: "Переключить поповер",
    nameEn: "Toggle popover",
    descriptionRu: "Открывает поповер, если он закрыт, и наоборот.",
    descriptionEn: "Opens the popover when closed and closes it otherwise.",
    code: "api.togglePopover();",
  },
  {
    id: "popover-guard",
    group: "popovers",
    nameRu: "Поповер с проверкой",
    nameEn: "Guarded popover",
    descriptionRu: "Переключает поповер только при его наличии.",
    descriptionEn: "Toggles the popover only when one is attached.",
    code: lines(
      "const children = Array.isArray(node.children) ? node.children : [];",
      'if (children.some((child) => child.type === "popover")) {',
      "  api.togglePopover();",
      "} else {",
      '  api.notify("Popover is not attached");',
      "}",
    ),
  },
  {
    id: "var-counter",
    group: "variables",
    nameRu: "Счётчик",
    nameEn: "Counter variable",
    descriptionRu: "Увеличивает сохранённое значение counter и показывает его.",
    descriptionEn: "Increments the saved counter value and shows it.",
    code: lines(
      'const count = Number(api.getVar("counter") ?? 0) + 1;',
      'api.setVar("counter", count);',
      'api.notify("Counter: " + count);',
    ),
  },
  {
    id: "var-click-count",
    group: "variables",
    nameRu: "Счётчик нажатий",
    nameEn: "Click count",
    descriptionRu: "Считает нажатия и отмечает каждое десятое.",
    descriptionEn: "Counts clicks and reports every tenth one.",
    code: lines(
      'const clicks = Number(api.getVar("clicks") ?? 0) + 1;',
      'api.setVar("clicks", clicks);',
      'if (clicks % 10 === 0) api.notify("Clicks: " + clicks);',
    ),
  },
  {
    id: "var-custom-toggle",
    group: "variables",
    nameRu: "Свой переключатель",
    nameEn: "Custom variable toggle",
    descriptionRu: "Переключает логическую переменную focusMode.",
    descriptionEn: "Toggles the boolean focusMode variable.",
    code: lines(
      'const enabled = api.getVar("focusMode") === true;',
      'api.setVar("focusMode", !enabled);',
      'api.notify(enabled ? "Focus mode off" : "Focus mode on");',
    ),
  },
  {
    id: "var-cycle",
    group: "variables",
    nameRu: "Цикл значений",
    nameEn: "Cycle through values",
    descriptionRu: "Перебирает режимы eco → balanced → performance.",
    descriptionEn: "Cycles through the eco → balanced → performance modes.",
    code: lines(
      'const modes = ["eco", "balanced", "performance"];',
      'const current = String(api.getVar("mode") ?? "balanced");',
      "const next = modes[(modes.indexOf(current) + 1) % modes.length];",
      'api.setVar("mode", next);',
      'api.notify("Mode: " + next);',
    ),
  },
  {
    id: "if-wifi",
    group: "conditions",
    nameRu: "Проверка Wi-Fi",
    nameEn: "Check Wi-Fi state",
    descriptionRu: "Если Wi-Fi включён, показывает уведомление, иначе открывает настройки.",
    descriptionEn: "Notifies when Wi-Fi is on, otherwise opens settings.",
    code: lines(
      "if (state.wifi) {",
      '  api.notify("Wi-Fi is on");',
      "} else {",
      "  api.openSettings();",
      "}",
    ),
  },
  {
    id: "if-low-battery",
    group: "conditions",
    nameRu: "Низкий заряд",
    nameEn: "Low battery warning",
    descriptionRu: "Предупреждает, если заряд ниже 20%.",
    descriptionEn: "Warns when the battery is below 20%.",
    code: lines(
      "if (state.battery < 20) {",
      '  api.notify("Battery low: " + state.battery + "%");',
      '  api.log("Low battery warning shown");',
      "}",
    ),
  },
  {
    id: "action-open-app",
    group: "actions",
    nameRu: "Открыть приложение",
    nameEn: "Open application",
    descriptionRu: "Открывает приложение Files и показывает уведомление.",
    descriptionEn: "Opens the Files app and shows a notification.",
    code: lines(
      'api.openApp("Files");',
      'api.notify("Opening Files");',
    ),
  },
  {
    id: "action-settings",
    group: "actions",
    nameRu: "Открыть настройки",
    nameEn: "Open settings",
    descriptionRu: "Открывает системные настройки.",
    descriptionEn: "Opens the system settings.",
    code: "api.openSettings();",
  },
  {
    id: "action-launcher",
    group: "actions",
    nameRu: "Открыть лаунчер",
    nameEn: "Open launcher",
    descriptionRu: "Открывает лаунчер приложений.",
    descriptionEn: "Opens the application launcher.",
    code: "api.openLauncher();",
  },
  {
    id: "action-lock",
    group: "actions",
    nameRu: "Заблокировать сессию",
    nameEn: "Lock session",
    descriptionRu: "Блокирует сессию в режиме предпросмотра.",
    descriptionEn: "Locks the session in preview mode.",
    code: "api.lock();",
  },
  {
    id: "action-screenshot",
    group: "actions",
    nameRu: "Снимок экрана",
    nameEn: "Take screenshot",
    descriptionRu: "Делает снимок экрана и сообщает об этом.",
    descriptionEn: "Takes a screenshot and reports it.",
    code: lines(
      "api.screenshot();",
      'api.notify("Screenshot captured");',
    ),
  },
  {
    id: "action-sequence",
    group: "actions",
    nameRu: "Вечерний режим",
    nameEn: "Evening mode",
    descriptionRu: "Переключает DND и ночной свет, затем показывает уведомление.",
    descriptionEn: "Toggles DND and night light, then shows a notification.",
    code: lines(
      "api.toggleDnd();",
      "api.toggleNightLight();",
      'api.notify("Evening mode toggled");',
    ),
  },
  {
    id: "diag-log-state",
    group: "diagnostics",
    nameRu: "Состояние в лог",
    nameEn: "Log system state",
    descriptionRu: "Записывает основные значения состояния в лог.",
    descriptionEn: "Writes key state values to the log.",
    code: lines(
      'api.log("Wi-Fi: " + state.wifi);',
      'api.log("Bluetooth: " + state.bluetooth);',
      'api.log("Battery: " + state.battery + "%");',
    ),
  },
  {
    id: "diag-state-json",
    group: "diagnostics",
    nameRu: "Состояние целиком",
    nameEn: "Copy state to log",
    descriptionRu: "Выводит полный снимок состояния в виде JSON.",
    descriptionEn: "Logs the full read-only state snapshot as JSON.",
    code: "api.log(JSON.stringify(state, null, 2));",
  },
  {
    id: "diag-current-node",
    group: "diagnostics",
    nameRu: "Текущий узел",
    nameEn: "Inspect current node",
    descriptionRu: "Показывает id, тип и имя текущего узла через api.currentNode().",
    descriptionEn: "Logs the current node id, type and name via api.currentNode().",
    code: lines(
      "const current = api.currentNode();",
      'api.log(current.id + " / " + current.type + " / " + current.name);',
    ),
  },
];
