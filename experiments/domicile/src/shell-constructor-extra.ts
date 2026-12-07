/**
 * Extra shell-constructor catalog.
 *
 * This module is intentionally pure data plus small builders: every entry is a
 * serialisable ScNode produced from the existing model constructors.  It is
 * kept separate from shell-constructor-model.ts so the base library stays
 * compact while the visual builder can opt into a much larger component shelf.
 */

import {
  createNode,
  makeBluetoothPopover,
  makeButton,
  makeNotificationsPopover,
  makePowerPopover,
  makeVolumePopover,
  makeWifiPopover,
  type ScLibraryGroup,
  type ScLibraryItem,
  type ScNode,
  type ScNodeType,
  type ScProps,
  type ScStyle,
} from "./shell-constructor-model";

type NodeOf<T extends ScNodeType> = ScNode & { type: T };

const nodeOf = <T extends ScNodeType>(
  type: T,
  name: string,
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
): NodeOf<T> => {
  const value = createNode(type, name, props, style, children);
  return { ...value, type };
};

const PANEL_STYLE: ScStyle = {
  height: 48,
  padding: 8,
  gap: 8,
  radius: 18,
  background: "rgba(9, 13, 22, 0.76)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.12)",
  borderWidth: 1,
  blur: 26,
};

const DOCK_STYLE: ScStyle = {
  height: 66,
  padding: 9,
  gap: 7,
  radius: 24,
  background: "rgba(10, 14, 23, 0.72)",
  color: "#f4f7ff",
  borderColor: "rgba(255,255,255,0.16)",
  borderWidth: 1,
  blur: 34,
};

const WIDGET_STYLE: ScStyle = {
  width: 32,
  height: 32,
  radius: 10,
  padding: 5,
  gap: 5,
  background: "rgba(255,255,255,0.06)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
};

const POPOVER_STYLE: ScStyle = {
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

const GLASS_STYLE: ScStyle = {
  padding: 10,
  gap: 6,
  radius: 14,
  background: "rgba(10, 14, 23, 0.58)",
  color: "#eef2ff",
  borderColor: "rgba(255,255,255,0.09)",
  borderWidth: 1,
  blur: 16,
};

const label = (text: string, name: string, style: ScStyle = {}): NodeOf<"label"> => {
  const value = nodeOf("label", name, {}, {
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

const button = (
  kind: string,
  name: string,
  iconName: string,
  action: string = "none",
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
  text?: string,
): NodeOf<"button"> => {
  const value = makeButton(kind, name, iconName, action, props, style, children);
  if (text !== undefined) value.text = text;
  return { ...value, type: "button" };
};

const iconButton = (
  kind: string,
  name: string,
  iconName: string,
  action: string = "none",
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
): NodeOf<"button"> => button(kind, name, iconName, action, props, { ...WIDGET_STYLE, ...style }, children);

const statusButton = (
  kind: string,
  name: string,
  iconName: string,
  props: ScProps = {},
  style: ScStyle = {},
  children: ScNode[] = [],
): NodeOf<"button"> => button(
  kind,
  name,
  iconName,
  children.length > 0 ? "openPopover" : "none",
  props,
  { ...WIDGET_STYLE, ...style },
  children,
);

const appButton = (name: string, iconName: string, style: ScStyle = {}): NodeOf<"button"> => button(
  "app",
  name,
  iconName,
  "openApp",
  { app: name },
  { ...WIDGET_STYLE, width: 40, height: 40, radius: 12, background: "rgba(255,255,255,0.055)", ...style },
  [],
  name,
);

const spacer = (): NodeOf<"spacer"> => {
  const value = nodeOf("spacer", "Распорка", {}, { width: 1 });
  value.props.flex = 1;
  return value;
};

const separator = (style: ScStyle = {}): NodeOf<"separator"> => nodeOf("separator", "Разделитель", {}, {
  width: 1,
  height: 26,
  background: "rgba(255,255,255,0.16)",
  radius: 2,
  ...style,
});

const clockLabel = (style: ScStyle = {}): NodeOf<"label"> => {
  const value = label("12:30", "Часы", {
    width: 54,
    height: 28,
    padding: 4,
    radius: 8,
    background: "rgba(255,255,255,0.06)",
    fontSize: 11,
    fontWeight: 700,
    ...style,
  });
  value.props.bind = "clock";
  return value;
};

const dateLabel = (style: ScStyle = {}): NodeOf<"label"> => {
  const value = label("Пн, 30 ноября", "Дата", {
    width: 116,
    height: 28,
    padding: 4,
    fontSize: 10,
    color: "rgba(238,242,255,0.6)",
    ...style,
  });
  value.props.bind = "date";
  return value;
};

const slider = (text: string, value: number, bind = "", style: ScStyle = {}): NodeOf<"slider"> => {
  const props: ScProps = { value };
  if (bind !== "") props.bind = bind;
  const node = nodeOf("slider", text, props, {
    width: 190,
    height: 32,
    padding: 2,
    color: "#eef2ff",
    ...style,
  });
  node.text = text;
  return node;
};

const popover = (
  name: string,
  children: ScNode[],
  style: ScStyle = {},
  props: ScProps = {},
): NodeOf<"popover"> => nodeOf(
  "popover",
  name,
  { anchor: "button", placement: "bottom", ...props },
  { ...POPOVER_STYLE, ...style },
  children,
);

const popoverTitle = (text: string): NodeOf<"label"> => label(text, "Заголовок", {
  fontSize: 16,
  fontWeight: 700,
  padding: 0,
});

const popoverHint = (text: string): NodeOf<"label"> => label(text, "Описание", {
  color: "rgba(255,255,255,0.55)",
  fontSize: 10,
  padding: 0,
});

const detailRow = (title: string, value: string, width = 220): NodeOf<"row"> => {
  const row = nodeOf("row", title, { align: "between" }, {
    width,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  });
  row.children.push(
    label(title, "Параметр", { fontSize: 9, color: "rgba(238,242,255,0.52)", padding: 0 }),
    label(value, "Значение", { fontSize: 9, fontWeight: 700, padding: 0 }),
  );
  return row;
};

const cityRow = (city: string, time: string, zone: string, width = 220): NodeOf<"row"> => {
  const row = nodeOf("row", city, { align: "between" }, {
    width,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  });
  row.children.push(
    label(city, "Город", { fontSize: 10, color: "rgba(238,242,255,0.76)", padding: 0 }),
    label(time, "Время", { fontSize: 10, fontWeight: 700, padding: 0 }),
    label(zone, "Часовой пояс", { width: 36, fontSize: 8, color: "rgba(238,242,255,0.4)", padding: 0 }),
  );
  return row;
};

const place = <T extends ScNode>(node: T, x: number, y: number): T => {
  node.x = x;
  node.y = y;
  return node;
};

// ---------------------------------------------------------------------------
// Widgets
// ---------------------------------------------------------------------------

const buildWorkspaceDots = (): NodeOf<"row"> => {
  const value = nodeOf("row", "Точки рабочих столов", {}, {
    width: 76,
    padding: 0,
    gap: 5,
    background: "transparent",
    borderWidth: 0,
  }, []);
  for (let index = 1; index <= 4; index += 1) {
    value.children.push(label(String(index), `Рабочий стол ${index}`, {
      width: 15,
      height: 15,
      padding: 0,
      radius: 8,
      fontSize: 8,
      fontWeight: 700,
      background: index === 1 ? "#7aa2ff" : "rgba(255,255,255,0.12)",
      color: index === 1 ? "#0b1220" : "rgba(238,242,255,0.52)",
    }));
  }
  return value;
};

const buildAnalogClock = (): NodeOf<"column"> => {
  const value = nodeOf("column", "Аналоговые часы", { align: "center" }, {
    width: 92,
    height: 92,
    padding: 0,
    gap: 0,
    radius: 46,
    background: "radial-gradient(circle at 50% 38%, rgba(64,84,126,0.95), rgba(7,10,18,0.98))",
    color: "#eef2ff",
    borderColor: "rgba(255,255,255,0.18)",
    borderWidth: 2,
    blur: 14,
    shadow: "0 12px 30px rgba(0,0,0,0.4)",
    extra: "position:relative;",
  });
  const tick = (text: string, left: number, top: number): NodeOf<"label"> => label(text, "Метка", {
    width: 12,
    height: 12,
    padding: 0,
    fontSize: 8,
    color: "rgba(238,242,255,0.55)",
    extra: `position:absolute;left:${left}px;top:${top}px;`,
  });
  const hand = (height: number, rotate: number, color: string): NodeOf<"separator"> => separator({
    width: 3,
    height,
    radius: 2,
    background: color,
    extra: `position:absolute;left:44.5px;top:${46 - height}px;transform-origin:50% 100%;transform:rotate(${rotate}deg);`,
  });
  value.children.push(
    tick("12", 40, 7),
    tick("3", 73, 40),
    tick("6", 40, 73),
    tick("9", 7, 40),
    hand(23, 42, "rgba(238,242,255,0.9)"),
    hand(33, 128, "#7aa2ff"),
    label("", "Центр", {
      width: 6,
      height: 6,
      padding: 0,
      radius: 3,
      background: "#eef2ff",
      extra: "position:absolute;left:43px;top:43px;",
    }),
  );
  return value;
};

const buildDigitalClock = (): NodeOf<"label"> => {
  const value = label("12:30", "Цифровые часы", {
    width: 96,
    height: 46,
    padding: 0,
    radius: 12,
    background: "transparent",
    color: "#f7f9ff",
    fontSize: 30,
    fontWeight: 800,
    letterSpacing: 0.5,
  });
  value.props.bind = "clock";
  return value;
};

const buildDateCard = (): NodeOf<"column"> => {
  const value = nodeOf("column", "Карточка даты", { align: "start" }, {
    width: 152,
    padding: 12,
    gap: 2,
    radius: 16,
    background: "rgba(122,162,255,0.1)",
    borderColor: "rgba(122,162,255,0.22)",
    borderWidth: 1,
  });
  value.children.push(
    label("Вторник", "День недели", {
      fontSize: 10,
      fontWeight: 600,
      color: "rgba(238,242,255,0.54)",
      padding: 0,
    }),
    label("30", "Число", {
      fontSize: 34,
      fontWeight: 800,
      padding: 0,
      extra: "line-height:1;",
    }),
    label("ноября 2026", "Месяц", {
      fontSize: 11,
      color: "rgba(238,242,255,0.72)",
      padding: 0,
    }),
  );
  return value;
};

const buildWorldClock = (): NodeOf<"column"> => nodeOf("column", "Мировые часы", {}, {
  ...GLASS_STYLE,
  width: 196,
}, [
  cityRow("Москва", "12:30", "+03", 176),
  cityRow("Лондон", "09:30", "GMT", 176),
  cityRow("Нью-Йорк", "04:30", "EST", 176),
  cityRow("Токио", "18:30", "JST", 176),
]);

const buildWeatherCurrent = (): NodeOf<"column"> => {
  const temperature = label("☀ 21°", "Температура", {
    fontSize: 20,
    fontWeight: 800,
    padding: 0,
  });
  temperature.props.bind = "weather";
  const header = nodeOf("row", "Заголовок погоды", { align: "between" }, {
    width: 158,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    temperature,
    button("weather", "Погода", "cloud", "none", {}, {
      ...WIDGET_STYLE,
      width: 28,
      height: 28,
      padding: 4,
      background: "transparent",
      borderWidth: 0,
      color: "#ffd28e",
    }),
  ]);
  return nodeOf("column", "Погода сейчас", {}, {
    width: 180,
    padding: 10,
    gap: 3,
    radius: 14,
    background: "rgba(255,183,94,0.08)",
    borderColor: "rgba(255,183,94,0.22)",
    borderWidth: 1,
  }, [
    header,
    label("Москва · ясно", "Город", { fontSize: 9, color: "rgba(238,242,255,0.6)", padding: 0 }),
    label("Ветер 3 м/с · влажность 42%", "Детали", {
      fontSize: 8,
      color: "rgba(238,242,255,0.42)",
      padding: 0,
    }),
  ]);
};

const buildWeatherForecast = (): NodeOf<"row"> => {
  const value = nodeOf("row", "Прогноз погоды", { align: "start" }, {
    width: 372,
    padding: 8,
    gap: 6,
    radius: 14,
    background: "rgba(255,255,255,0.035)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  });
  const days: readonly [string, string, string][] = [
    ["Пн", "☀ 22°", "12°"],
    ["Вт", "☁ 19°", "11°"],
    ["Ср", "☂ 16°", "9°"],
    ["Чт", "☀ 20°", "10°"],
  ];
  for (const [day, high, low] of days) {
    value.children.push(nodeOf("column", day, { align: "center" }, {
      width: 82,
      padding: 8,
      gap: 3,
      radius: 10,
      background: "rgba(255,255,255,0.04)",
    }, [
      label(day, "День", { fontSize: 8, fontWeight: 700, color: "rgba(238,242,255,0.46)", padding: 0 }),
      label(high, "Максимум", { fontSize: 10, fontWeight: 700, padding: 0 }),
      label(low, "Минимум", { fontSize: 8, color: "rgba(238,242,255,0.42)", padding: 0 }),
    ]));
  }
  return value;
};

const buildGauge = (name: string, value: number, accent: string): NodeOf<"slider"> => {
  const node = slider(name, value, "", {
    width: 190,
    height: 34,
    padding: 7,
    radius: 10,
    background: "rgba(255,255,255,0.035)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    color: accent,
  });
  return node;
};

const buildCpuGauge = (): NodeOf<"slider"> => buildGauge("CPU", 34, "#a9c0ff");

const buildRamGauge = (): NodeOf<"slider"> => buildGauge("RAM", 58, "#8ff0bb");

const buildDiskGauge = (): NodeOf<"slider"> => buildGauge("Диск", 72, "#ffd28e");

const buildNetworkSpeed = (): NodeOf<"column"> => {
  const channels = nodeOf("row", "Каналы", { align: "between" }, {
    width: 156,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    label("↓ 24.8", "Загрузка", { fontSize: 16, fontWeight: 800, color: "#8ff0bb", padding: 0 }),
    label("↑ 3.2", "Отдача", { fontSize: 16, fontWeight: 800, color: "#a9c0ff", padding: 0 }),
  ]);
  return nodeOf("column", "Скорость сети", {}, {
    width: 176,
    padding: 10,
    gap: 4,
    radius: 14,
    background: "rgba(122,162,255,0.07)",
    borderColor: "rgba(122,162,255,0.18)",
    borderWidth: 1,
  }, [
    channels,
    label("Мбит/с · HomeNet", "Сеть", { fontSize: 8, color: "rgba(238,242,255,0.46)", padding: 0 }),
  ]);
};

const buildVpnToggle = (): NodeOf<"button"> => button(
  "vpn",
  "VPN",
  "shield",
  "none",
  { on: true, showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 96,
    height: 34,
    gap: 6,
    fontSize: 10,
    color: "#8ff0bb",
    background: "rgba(126,226,168,0.1)",
    borderColor: "rgba(126,226,168,0.24)",
  },
  [],
  "VPN",
);

const buildBatteryRing = (): NodeOf<"column"> => {
  const percent = label("76%", "Заряд", {
    padding: 0,
    fontSize: 18,
    fontWeight: 800,
    color: "#eafff2",
  });
  percent.props.bind = "battery";
  return nodeOf("column", "Кольцо батареи", { align: "center" }, {
    width: 80,
    height: 80,
    padding: 6,
    gap: 0,
    radius: 40,
    background: "rgba(126,226,168,0.08)",
    color: "#eef2ff",
    borderColor: "rgba(126,226,168,0.75)",
    borderWidth: 3,
    shadow: "0 0 24px rgba(126,226,168,0.12)",
  }, [
    percent,
    label("заряд", "Подпись", {
      padding: 0,
      fontSize: 7,
      fontWeight: 600,
      color: "rgba(238,242,255,0.5)",
    }),
  ]);
};

const buildChargingStatus = (): NodeOf<"column"> => {
  const value = nodeOf("column", "Статус зарядки", { condition: "charging" }, {
    width: 170,
    padding: 10,
    gap: 5,
    radius: 14,
    background: "rgba(126,226,168,0.08)",
    borderColor: "rgba(126,226,168,0.24)",
    borderWidth: 1,
  });
  const heading = nodeOf("row", "Заголовок зарядки", { align: "start" }, {
    width: 150,
    padding: 0,
    gap: 7,
    background: "transparent",
    borderWidth: 0,
  }, [
    iconButton("charging", "Зарядка", "batteryCharging", "none", {}, {
      width: 26,
      height: 26,
      padding: 3,
      background: "rgba(126,226,168,0.14)",
      color: "#8ff0bb",
    }),
    label("На зарядке", "Подпись", {
      padding: 0,
      fontSize: 10,
      fontWeight: 700,
      color: "#8ff0bb",
    }),
  ]);
  value.children.push(
    heading,
    label("76% · до 100% около 45 мин", "Оценка", {
      padding: 0,
      fontSize: 9,
      color: "rgba(238,242,255,0.5)",
    }),
  );
  return value;
};

const buildNowPlaying = (): NodeOf<"column"> => {
  const title = label("Infinity Dreams", "Трек", { fontSize: 12, fontWeight: 700, padding: 0 });
  title.props.bind = "media-title";
  return nodeOf("column", "Сейчас играет", {}, {
    width: 210,
    padding: 10,
    gap: 4,
    radius: 14,
    background: "rgba(255,255,255,0.045)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  }, [
    label("СЕЙЧАС ИГРАЕТ", "Надпись", {
      fontSize: 8,
      fontWeight: 800,
      letterSpacing: 0.8,
      color: "rgba(238,242,255,0.4)",
      padding: 0,
    }),
    title,
    label("Nova Waves", "Исполнитель", {
      fontSize: 9,
      color: "rgba(238,242,255,0.55)",
      padding: 0,
    }),
  ]);
};

const buildMediaControls = (): NodeOf<"row"> => nodeOf("row", "Управление медиа", { align: "center" }, {
  width: 176,
  padding: 4,
  gap: 6,
  radius: 12,
  background: "rgba(255,255,255,0.04)",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
}, [
  iconButton("media", "Предыдущий", "previous", "mediaPrev", {}, { width: 34, height: 34 }),
  iconButton("media", "Играть", "play", "mediaPlay", {}, {
    width: 40,
    height: 40,
    radius: 20,
    background: "rgba(122,162,255,0.2)",
  }),
  iconButton("media", "Следующий", "next", "mediaNext", {}, { width: 34, height: 34 }),
  iconButton("media", "Избранное", "star", "none", {}, {
    width: 30,
    height: 30,
    background: "transparent",
    borderWidth: 0,
  }),
]);

const buildNotificationBadge = (): NodeOf<"button"> => {
  const value = statusButton("notifications", "Уведомления", "bell", { count: 5 }, {
    width: 42,
    height: 34,
  }, [makeNotificationsPopover()]);
  value.props.condition = "notifications";
  return value;
};

const buildClipboardWidget = (): NodeOf<"button"> => statusButton("clipboard", "Буфер обмена", "clipboard", {}, {
  width: 96,
  height: 34,
  gap: 6,
  fontSize: 10,
}, [buildClipboardHistoryPopover()]);

const buildScreenRecord = (): NodeOf<"button"> => button(
  "record",
  "Запись экрана",
  "camera",
  "none",
  { on: true, showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 88,
    height: 32,
    gap: 6,
    fontSize: 10,
    color: "#ff9b9b",
    background: "rgba(255,95,95,0.12)",
    borderColor: "rgba(255,95,95,0.3)",
  },
  [],
  "REC",
);

const buildScreenshotWidget = (): NodeOf<"button"> => button(
  "screenshot",
  "Снимок экрана",
  "crop",
  "screenshot",
  { showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 94,
    height: 32,
    gap: 6,
    fontSize: 10,
  },
  [],
  "Снимок",
);

const buildWindowTitle = (): NodeOf<"label"> => label("Infinity — Рабочий стол", "Заголовок окна", {
  width: 190,
  height: 28,
  padding: 4,
  fontSize: 10,
  color: "rgba(238,242,255,0.74)",
  fontWeight: 500,
});

const buildTrafficLights = (): NodeOf<"row"> => {
  const value = nodeOf("row", "Светофор окна", {}, {
    width: 66,
    padding: 0,
    gap: 6,
    background: "transparent",
    borderWidth: 0,
  });
  const dots: readonly [string, string][] = [
    ["#ff5f57", "Закрыть"],
    ["#febc2e", "Свернуть"],
    ["#28c840", "Развернуть"],
  ];
  for (const [color, name] of dots) {
    value.children.push(button("window", name, "", "none", { showLabel: false }, {
      width: 13,
      height: 13,
      padding: 0,
      radius: 7,
      background: color,
      color: "#0b0f17",
      borderWidth: 0,
    }));
  }
  return value;
};

const buildSystemTray = (): NodeOf<"row"> => nodeOf("row", "Системный трей", { align: "end" }, {
  width: 176,
  height: 34,
  padding: 4,
  gap: 4,
  radius: 10,
  background: "rgba(255,255,255,0.04)",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
}, [
  statusButton("wifi", "Wi-Fi", "wifi", { on: true }, { width: 26, height: 26, padding: 4 }, [makeWifiPopover()]),
  statusButton("volume", "Звук", "volume", {}, { width: 26, height: 26, padding: 4 }, [makeVolumePopover()]),
  button("battery", "Батарея", "battery", "none", { percent: 76 }, {
    ...WIDGET_STYLE,
    width: 42,
    height: 26,
    padding: 4,
  }),
  clockLabel({ width: 42, height: 26, background: "transparent", fontSize: 9, padding: 2 }),
]);

const buildUserAvatar = (): NodeOf<"button"> => button(
  "user",
  "Пользователь",
  "",
  "openSettings",
  { showLabel: true },
  {
    width: 38,
    height: 38,
    padding: 0,
    radius: 19,
    gap: 0,
    fontSize: 11,
    fontWeight: 800,
    background: "linear-gradient(135deg, rgba(122,162,255,0.9), rgba(255,141,107,0.9))",
    color: "#0b0f17",
    borderWidth: 0,
  },
  [],
  "IS",
);

const buildQuickNote = (): NodeOf<"column"> => {
  const header = nodeOf("row", "Шапка заметки", { align: "between" }, {
    width: 180,
    padding: 0,
    gap: 6,
    background: "transparent",
    borderWidth: 0,
  }, [
    label("Заметка", "Заголовок", {
      fontSize: 11,
      fontWeight: 700,
      color: "#ffe7a3",
      padding: 0,
    }),
    iconButton("pin", "Закрепить", "pin", "none", {}, {
      width: 20,
      height: 20,
      padding: 2,
      background: "transparent",
      borderWidth: 0,
      color: "#ffe7a3",
    }),
  ]);
  return nodeOf("column", "Быстрая заметка", {}, {
    width: 204,
    padding: 12,
    gap: 6,
    radius: 14,
    background: "rgba(255,215,120,0.08)",
    borderColor: "rgba(255,215,120,0.24)",
    borderWidth: 1,
    blur: 12,
  }, [
    header,
    label("Собрать новую панель для domicile", "Текст заметки", {
      fontSize: 10,
      color: "rgba(255,247,220,0.76)",
      padding: 0,
      extra: "white-space:normal;",
    }),
  ]);
};

const buildSearchField = (): NodeOf<"button"> => button(
  "search",
  "Поиск приложений",
  "search",
  "openLauncher",
  { showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 230,
    height: 34,
    padding: 8,
    gap: 7,
    radius: 10,
    fontSize: 10,
    background: "rgba(255,255,255,0.045)",
    borderColor: "rgba(255,255,255,0.1)",
    color: "rgba(238,242,255,0.62)",
    extra: "justify-content:flex-start;",
  },
  [],
  "Поиск приложений…",
);

const buildAppGrid = (): NodeOf<"grid"> => {
  const value = nodeOf("grid", "Сетка приложений", { columns: 4 }, {
    width: 220,
    padding: 8,
    gap: 6,
    radius: 16,
    background: "rgba(10,14,23,0.55)",
    borderColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
    blur: 14,
  });
  const apps: readonly [string, string][] = [
    ["Terminal", "terminal"],
    ["Browser", "globe"],
    ["Files", "folder"],
    ["Notes", "doc"],
    ["Music", "play"],
    ["Photos", "camera"],
    ["Settings", "settings"],
    ["Mail", "mail"],
  ];
  for (const [name, glyph] of apps) {
    value.children.push(appButton(name, glyph, { width: 44, height: 44, radius: 13 }));
  }
  return value;
};

const buildVolumeSlider = (): NodeOf<"slider"> => slider("Громкость", 45, "volume", {
  width: 210,
  height: 34,
});

const buildBrightnessSlider = (): NodeOf<"slider"> => slider("Яркость", 68, "brightness", {
  width: 210,
  height: 34,
});

const buildMiniCalendar = (): NodeOf<"column"> => {
  const header = nodeOf("row", "Месяц", { align: "between" }, {
    width: 184,
    padding: 0,
    gap: 4,
    background: "transparent",
    borderWidth: 0,
  }, [
    label("Ноябрь 2026", "Месяц", { fontSize: 11, fontWeight: 700, padding: 0 }),
    iconButton("calendar", "Календарь", "calendar", "none", {}, {
      width: 20,
      height: 20,
      padding: 2,
      background: "transparent",
      borderWidth: 0,
    }),
  ]);
  const grid = nodeOf("grid", "Дни", { columns: 7 }, {
    width: 184,
    padding: 0,
    gap: 2,
    background: "transparent",
    borderWidth: 0,
  });
  for (const day of ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"]) {
    grid.children.push(label(day, "День недели", {
      width: 24,
      height: 16,
      padding: 0,
      fontSize: 7,
      fontWeight: 600,
      color: "rgba(238,242,255,0.4)",
    }));
  }
  for (let day = 1; day <= 30; day += 1) {
    grid.children.push(label(String(day), `День ${day}`, {
      width: 24,
      height: 20,
      padding: 0,
      fontSize: 8,
      radius: 6,
      fontWeight: day === 30 ? 800 : 500,
      background: day === 30 ? "rgba(122,162,255,0.32)" : "transparent",
      color: day === 30 ? "#ffffff" : "rgba(238,242,255,0.66)",
    }));
  }
  return nodeOf("column", "Мини-календарь", {}, {
    width: 210,
    padding: 10,
    gap: 5,
    radius: 14,
    background: "rgba(10,14,23,0.55)",
    borderColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
  }, [header, grid]);
};

const buildDndWidget = (): NodeOf<"button"> => button(
  "dnd",
  "Не беспокоить",
  "moon",
  "toggleDnd",
  { on: false, showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 138,
    height: 34,
    gap: 6,
    fontSize: 10,
    background: "rgba(177,140,255,0.09)",
    borderColor: "rgba(177,140,255,0.2)",
  },
  [],
  "Не беспокоить",
);

const buildNightWidget = (): NodeOf<"button"> => button(
  "night",
  "Ночной свет",
  "sun",
  "toggleNightLight",
  { on: false, showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 130,
    height: 34,
    gap: 6,
    fontSize: 10,
    background: "rgba(255,183,94,0.09)",
    borderColor: "rgba(255,183,94,0.2)",
  },
  [],
  "Ночной свет",
);

const buildThemeWidget = (): NodeOf<"button"> => button(
  "theme",
  "Тема",
  "moon",
  "toggleTheme",
  { on: true, showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 118,
    height: 34,
    gap: 6,
    fontSize: 10,
    background: "rgba(122,162,255,0.11)",
    borderColor: "rgba(122,162,255,0.22)",
  },
  [],
  "Тёмная тема",
);

const buildLockWidget = (): NodeOf<"button"> => button(
  "lock",
  "Блокировка",
  "lock",
  "lock",
  { showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 128,
    height: 34,
    gap: 6,
    fontSize: 10,
  },
  [],
  "Заблокировать",
);

const buildPowerWidget = (): NodeOf<"button"> => button(
  "power",
  "Питание",
  "power",
  "openPopover",
  { showLabel: true },
  {
    ...WIDGET_STYLE,
    width: 104,
    height: 34,
    gap: 6,
    fontSize: 10,
    color: "#ff9b9b",
    background: "rgba(255,95,95,0.09)",
    borderColor: "rgba(255,95,95,0.22)",
  },
  [makePowerPopover()],
  "Питание",
);

// ---------------------------------------------------------------------------
// Panels and docks
// ---------------------------------------------------------------------------

const buildFloatingPanel = (): NodeOf<"panel"> => {
  const value = nodeOf("panel", "Плавающая панель", { position: "top", align: "center" }, {
    ...PANEL_STYLE,
    width: 680,
    height: 44,
    padding: 6,
    gap: 7,
    radius: 22,
    background: "rgba(7, 10, 18, 0.72)",
    borderColor: "rgba(255,255,255,0.14)",
    shadow: "0 16px 44px rgba(0,0,0,0.42)",
  });
  value.children.push(
    button("brand", "InfinityOS", "infinity", "openLauncher", { showLabel: true }, {
      width: 108,
      height: 28,
      gap: 6,
      fontSize: 11,
      background: "transparent",
      borderWidth: 0,
    }, [], "InfinityOS"),
    separator({ height: 18 }),
    buildWorkspaceDots(),
    spacer(),
    clockLabel({ width: 46, background: "transparent" }),
    dateLabel({ width: 98, color: "rgba(238,242,255,0.6)" }),
    statusButton("wifi", "Wi-Fi", "wifi", { on: true }, {}, [makeWifiPopover()]),
    statusButton("volume", "Звук", "volume", {}, {}, [makeVolumePopover()]),
    button("battery", "Батарея", "battery", "none", { percent: 76 }, {
      ...WIDGET_STYLE,
      width: 50,
    }),
    statusButton("notifications", "Уведомления", "bell", { count: 3 }, {}, [makeNotificationsPopover()]),
  );
  return value;
};

const buildWidgetShelf = (): NodeOf<"panel"> => nodeOf("panel", "Полка виджетов", {
  position: "bottom",
  align: "center",
}, {
  ...PANEL_STYLE,
  width: 740,
  height: 100,
  padding: 10,
  gap: 10,
  radius: 28,
  background: "rgba(12, 16, 26, 0.64)",
  borderColor: "rgba(255,255,255,0.14)",
  blur: 30,
  shadow: "0 18px 50px rgba(0,0,0,0.38)",
}, [
  buildWeatherCurrent(),
  separator(),
  buildNowPlaying(),
  separator(),
  buildBatteryRing(),
  buildMediaControls(),
]);

const buildSideRail = (): NodeOf<"panel"> => nodeOf("panel", "Боковой рельс", {
  position: "left",
  align: "start",
}, {
  ...PANEL_STYLE,
  height: undefined,
  width: 54,
  padding: 7,
  gap: 8,
  radius: 20,
  background: "rgba(8, 11, 19, 0.7)",
}, [
  appButton("InfinityOS", "infinity", {
    width: 38,
    height: 38,
    radius: 12,
    background: "rgba(255,141,107,0.14)",
    color: "#ffb39d",
  }),
  separator({ width: 30, height: 1 }),
  appButton("Terminal", "terminal"),
  appButton("Browser", "globe"),
  appButton("Files", "folder"),
  appButton("Notes", "doc"),
  spacer(),
  statusButton("wifi", "Wi-Fi", "wifi", { on: true }, { width: 38, height: 38 }, [makeWifiPopover()]),
  statusButton("volume", "Звук", "volume", {}, { width: 38, height: 38 }, [makeVolumePopover()]),
  iconButton("settings", "Настройки", "settings", "openSettings", {}, { width: 38, height: 38 }),
  iconButton("lock", "Блокировка", "lock", "lock", {}, { width: 38, height: 38 }),
]);

const buildMinimalTopBar = (): NodeOf<"panel"> => nodeOf("panel", "Минимальный верхний бар", {
  position: "top",
  align: "start",
}, {
  ...PANEL_STYLE,
  width: 960,
  height: 30,
  padding: 3,
  gap: 10,
  radius: 15,
  background: "rgba(5, 8, 14, 0.62)",
  borderColor: "rgba(255,255,255,0.08)",
  blur: 20,
}, [
  label("∞", "Знак", {
    width: 22,
    fontSize: 14,
    fontWeight: 800,
    color: "#ffb39d",
    padding: 0,
  }),
  spacer(),
  clockLabel({ width: 42, height: 24, background: "transparent", fontSize: 10 }),
  button("wifi", "Wi-Fi", "wifi", "none", { on: true }, {
    ...WIDGET_STYLE,
    width: 24,
    height: 24,
    padding: 3,
    background: "transparent",
    borderWidth: 0,
  }),
  button("battery", "Батарея", "battery", "none", { percent: 76 }, {
    ...WIDGET_STYLE,
    width: 36,
    height: 24,
    padding: 3,
    background: "transparent",
    borderWidth: 0,
  }),
  button("notifications", "Уведомления", "bell", "none", { count: 2 }, {
    ...WIDGET_STYLE,
    width: 26,
    height: 24,
    padding: 3,
    background: "transparent",
    borderWidth: 0,
  }),
]);

const buildGamingBar = (): NodeOf<"panel"> => nodeOf("panel", "Игровая панель", {
  position: "bottom",
  align: "start",
}, {
  ...PANEL_STYLE,
  width: 820,
  height: 42,
  padding: 7,
  gap: 10,
  radius: 14,
  background: "rgba(22, 10, 16, 0.78)",
  borderColor: "rgba(255,141,107,0.34)",
  shadow: "0 12px 32px rgba(255,80,60,0.12)",
}, [
  button("game", "Игровой режим", "activity", "none", { on: true }, {
    ...WIDGET_STYLE,
    width: 32,
    height: 28,
    padding: 4,
    color: "#ffb39d",
    background: "rgba(255,141,107,0.14)",
    borderColor: "rgba(255,141,107,0.24)",
  }),
  label("GAME MODE", "Режим", {
    fontSize: 9,
    fontWeight: 800,
    letterSpacing: 1.2,
    color: "#ffb39d",
    padding: 0,
  }),
  separator({ height: 20 }),
  label("CPU 42%", "CPU", { fontSize: 9, color: "rgba(238,242,255,0.72)", padding: 0 }),
  label("GPU 61°", "GPU", { fontSize: 9, color: "rgba(238,242,255,0.72)", padding: 0 }),
  label("FPS 144", "FPS", { fontSize: 9, color: "#8ff0bb", padding: 0 }),
  spacer(),
  clockLabel({ width: 44, height: 24, background: "transparent", fontSize: 10 }),
  iconButton("power", "Питание", "power", "openPopover", {}, {
    width: 28,
    height: 26,
    padding: 4,
  }, [makePowerPopover()]),
]);

const buildVerticalRail = (): NodeOf<"panel"> => nodeOf("panel", "Вертикальный рельс", {
  position: "right",
  align: "center",
}, {
  ...PANEL_STYLE,
  height: undefined,
  width: 52,
  padding: 6,
  gap: 8,
  radius: 18,
  background: "rgba(9, 12, 20, 0.68)",
}, [
  iconButton("launcher", "Приложения", "apps", "openLauncher", {}, { width: 36, height: 36, radius: 11 }),
  statusButton("wifi", "Wi-Fi", "wifi", { on: true }, { width: 36, height: 36 }, [makeWifiPopover()]),
  statusButton("bluetooth", "Bluetooth", "bluetooth", { on: false }, { width: 36, height: 36 }, [makeBluetoothPopover()]),
  statusButton("volume", "Звук", "volume", {}, { width: 36, height: 36 }, [makeVolumePopover()]),
  spacer(),
  iconButton("theme", "Тема", "moon", "toggleTheme", { on: true }, { width: 36, height: 36 }),
  iconButton("dnd", "Не беспокоить", "moon", "toggleDnd", { on: false }, { width: 36, height: 36 }),
  iconButton("lock", "Блокировка", "lock", "lock", {}, { width: 36, height: 36 }),
  iconButton("power", "Питание", "power", "openPopover", {}, { width: 36, height: 36 }, [makePowerPopover()]),
]);

const buildSmartDock = (): NodeOf<"dock"> => nodeOf("dock", "Умный док", {
  position: "bottom",
  align: "center",
}, {
  ...DOCK_STYLE,
  width: 352,
  height: 64,
  padding: 8,
  gap: 6,
  radius: 22,
  background: "rgba(10, 13, 22, 0.7)",
}, [
  appButton("Launcher", "apps", {
    width: 42,
    height: 42,
    radius: 13,
    background: "rgba(122,162,255,0.16)",
    color: "#a9c0ff",
  }),
  separator(),
  appButton("Terminal", "terminal"),
  appButton("Browser", "globe"),
  appButton("Files", "folder"),
  appButton("Notes", "doc"),
  separator(),
  iconButton("settings", "Настройки", "settings", "openSettings", {}, { width: 42, height: 42, radius: 13 }),
]);

const buildCompactDock = (): NodeOf<"dock"> => nodeOf("dock", "Компактный док", {
  position: "bottom",
  align: "center",
}, {
  ...DOCK_STYLE,
  width: 272,
  height: 54,
  padding: 7,
  gap: 5,
  radius: 27,
  background: "rgba(8, 11, 18, 0.78)",
}, [
  appButton("Terminal", "terminal", { width: 38, height: 38 }),
  appButton("Browser", "globe", { width: 38, height: 38 }),
  appButton("Files", "folder", { width: 38, height: 38 }),
  appButton("Notes", "doc", { width: 38, height: 38 }),
  separator({ height: 22 }),
  iconButton("launcher", "Все приложения", "apps", "openLauncher", {}, { width: 38, height: 38 }),
]);

// ---------------------------------------------------------------------------
// Containers
// ---------------------------------------------------------------------------

const buildGlassCard = (): NodeOf<"column"> => {
  const header = nodeOf("row", "Шапка карточки", { align: "between" }, {
    width: 276,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    label("Быстрые заметки", "Заголовок", { fontSize: 13, fontWeight: 700, padding: 0 }),
    iconButton("more", "Ещё", "more", "none", {}, {
      width: 24,
      height: 24,
      padding: 3,
      background: "transparent",
      borderWidth: 0,
    }),
  ]);
  return nodeOf("column", "Стеклянная карточка", {}, {
    width: 304,
    padding: 14,
    gap: 8,
    radius: 18,
    background: "rgba(10, 14, 23, 0.62)",
    color: "#eef2ff",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    blur: 20,
    shadow: "0 14px 38px rgba(0,0,0,0.32)",
  }, [
    header,
    label("Соберите здесь любые виджеты: часы, погоду или заметку.", "Описание", {
      color: "rgba(238,242,255,0.54)",
      fontSize: 10,
      padding: 0,
    }),
    separator({ width: 276, height: 1 }),
    nodeOf("row", "Действия", { align: "start" }, {
      width: 276,
      padding: 0,
      gap: 6,
      background: "transparent",
      borderWidth: 0,
    }, [
      button("action", "Открыть", "play", "openApp", { app: "Notes", showLabel: true }, {
        ...WIDGET_STYLE,
        width: 84,
        height: 28,
        radius: 8,
        fontSize: 10,
      }, [], "Открыть"),
      button("action", "Скрыть", "close", "none", { showLabel: true }, {
        ...WIDGET_STYLE,
        width: 72,
        height: 28,
        radius: 8,
        fontSize: 10,
        background: "transparent",
      }, [], "Скрыть"),
    ]),
  ]);
};

const buildStack = (): NodeOf<"column"> => {
  const value = nodeOf("column", "Стопка", {}, {
    width: 260,
    padding: 8,
    gap: 6,
    radius: 14,
    background: "rgba(255,255,255,0.04)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  });
  for (let index = 1; index <= 4; index += 1) {
    value.children.push(nodeOf("row", `Слой ${index}`, { align: "between" }, {
      width: 244,
      padding: 8,
      gap: 6,
      radius: 10,
      background: index === 1 ? "rgba(122,162,255,0.12)" : "rgba(255,255,255,0.04)",
      borderColor: "rgba(255,255,255,0.06)",
      borderWidth: 1,
    }, [
      label(`Элемент ${index}`, "Название", { fontSize: 10, padding: 0 }),
      iconButton("more", "Ещё", "more", "none", {}, {
        width: 20,
        height: 20,
        padding: 2,
        background: "transparent",
        borderWidth: 0,
      }),
    ]));
  }
  return value;
};

const buildScrollArea = (): NodeOf<"column"> => {
  const value = nodeOf("column", "Прокручиваемая область", {}, {
    width: 280,
    height: 184,
    padding: 8,
    gap: 6,
    radius: 14,
    background: "rgba(255,255,255,0.035)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    extra: "overflow-y:auto;overflow-x:hidden;",
  });
  for (let index = 1; index <= 6; index += 1) {
    value.children.push(nodeOf("row", `Строка ${index}`, { align: "between" }, {
      width: 264,
      height: 30,
      padding: 6,
      gap: 6,
      radius: 8,
      background: "rgba(255,255,255,0.04)",
    }, [
      label(`Событие ${index}`, "Событие", {
        fontSize: 9,
        color: "rgba(238,242,255,0.7)",
        padding: 0,
      }),
      label(`${index * 2} мин`, "Время", {
        fontSize: 9,
        color: "rgba(238,242,255,0.4)",
        padding: 0,
      }),
    ]));
  }
  return value;
};

const buildSplitRow = (): NodeOf<"row"> => {
  const left = nodeOf("column", "Левая часть", {}, {
    width: 190,
    padding: 10,
    gap: 6,
    radius: 12,
    background: "rgba(122,162,255,0.1)",
    borderColor: "rgba(122,162,255,0.22)",
    borderWidth: 1,
  }, [
    label("Проект", "Заголовок", { fontSize: 12, fontWeight: 700, padding: 0 }),
    label("domicile · shell", "Подпись", {
      fontSize: 9,
      color: "rgba(238,242,255,0.5)",
      padding: 0,
    }),
  ]);
  const right = nodeOf("column", "Правая часть", {}, {
    width: 190,
    padding: 10,
    gap: 6,
    radius: 12,
    background: "rgba(255,255,255,0.04)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  }, [
    label("Статус", "Заголовок", { fontSize: 12, fontWeight: 700, padding: 0 }),
    label("Черновик · 12 слоёв", "Подпись", {
      fontSize: 9,
      color: "rgba(238,242,255,0.5)",
      padding: 0,
    }),
  ]);
  return nodeOf("row", "Разделённая строка", { align: "start" }, {
    width: 420,
    height: 132,
    padding: 10,
    gap: 10,
    radius: 16,
    background: "rgba(255,255,255,0.035)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  }, [left, right]);
};

const buildToolbar = (): NodeOf<"row"> => nodeOf("row", "Тулбар", { align: "start" }, {
  width: 360,
  height: 44,
  padding: 6,
  gap: 6,
  radius: 12,
  background: "rgba(255,255,255,0.04)",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
}, [
  iconButton("back", "Назад", "chevronLeft", "none", {}, { width: 30, height: 30 }),
  iconButton("forward", "Вперёд", "chevronRight", "none", {}, { width: 30, height: 30 }),
  iconButton("reload", "Обновить", "refresh", "none", {}, { width: 30, height: 30 }),
  separator({ height: 20 }),
  iconButton("grid", "Сетка", "grid", "none", {}, { width: 30, height: 30 }),
  spacer(),
  label("100%", "Масштаб", { width: 40, fontSize: 9, color: "rgba(238,242,255,0.5)", padding: 0 }),
]);

const buildSection = (): NodeOf<"column"> => {
  const header = nodeOf("row", "Заголовок секции", { align: "between" }, {
    width: 296,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    label("Система", "Заголовок", { fontSize: 12, fontWeight: 700, padding: 0 }),
    iconButton("more", "Ещё", "more", "none", {}, {
      width: 22,
      height: 22,
      padding: 2,
      background: "transparent",
      borderWidth: 0,
    }),
  ]);
  return nodeOf("column", "Секция", {}, {
    width: 320,
    padding: 12,
    gap: 8,
    radius: 14,
    background: "rgba(10,14,23,0.55)",
    borderColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
  }, [
    header,
    separator({ width: 296, height: 1 }),
    detailRow("Процессор", "42%", 296),
    detailRow("Память", "58%", 296),
    detailRow("Диск", "72%", 296),
  ]);
};

const buildTabsStrip = (): NodeOf<"row"> => {
  const value = nodeOf("row", "Полоса вкладок", { align: "start" }, {
    width: 380,
    height: 40,
    padding: 4,
    gap: 4,
    radius: 12,
    background: "rgba(255,255,255,0.04)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  });
  const tabs = ["Обзор", "Виджеты", "Темы", "Настройки"];
  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index] ?? "";
    value.children.push(button("tab", tab, "", "none", { active: index === 0, showLabel: true }, {
      width: 90,
      height: 30,
      radius: 9,
      padding: 5,
      fontSize: 10,
      borderWidth: 0,
      background: index === 0 ? "rgba(122,162,255,0.24)" : "transparent",
      color: index === 0 ? "#ffffff" : "rgba(238,242,255,0.55)",
    }, [], tab));
  }
  return value;
};

const buildFreeCanvas = (): NodeOf<"free"> => {
  const value = nodeOf("free", "Свободный холст", {}, {
    width: 380,
    height: 220,
    padding: 0,
    radius: 16,
    background: "rgba(255,255,255,0.025)",
    borderColor: "rgba(122,162,255,0.22)",
    borderWidth: 1,
    extra: "background-image:linear-gradient(rgba(255,255,255,0.04) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,0.04) 1px,transparent 1px);background-size:24px 24px;",
  });
  value.children.push(
    place(buildDigitalClock(), 24, 28),
    place(buildDateCard(), 196, 28),
    place(buildWeatherCurrent(), 24, 104),
    place(buildBatteryRing(), 276, 118),
  );
  return value;
};

const buildTileBoard = (): NodeOf<"grid"> => {
  const value = nodeOf("grid", "Плиточная доска", { columns: 4 }, {
    width: 380,
    padding: 10,
    gap: 8,
    radius: 16,
    background: "rgba(10,14,23,0.55)",
    borderColor: "rgba(255,255,255,0.09)",
    borderWidth: 1,
  });
  for (let index = 1; index <= 8; index += 1) {
    value.children.push(nodeOf("column", `Плитка ${index}`, { align: "center" }, {
      width: 82,
      height: 64,
      padding: 7,
      gap: 4,
      radius: 10,
      background: "rgba(255,255,255,0.04)",
      borderColor: "rgba(255,255,255,0.06)",
      borderWidth: 1,
    }, [
      iconButton("tile", "Иконка", index % 2 === 0 ? "layers" : "grid", "none", {}, {
        width: 26,
        height: 26,
        padding: 4,
        background: "transparent",
        borderWidth: 0,
      }),
      label(`Плитка ${index}`, "Название", {
        fontSize: 8,
        color: "rgba(238,242,255,0.65)",
        padding: 0,
      }),
    ]));
  }
  return value;
};

// ---------------------------------------------------------------------------
// Popovers
// ---------------------------------------------------------------------------

const buildBatteryDetailsPopover = (): NodeOf<"popover"> => {
  const percent = label("76%", "Заряд", { fontSize: 28, fontWeight: 800, padding: 0 });
  percent.props.bind = "battery";
  return popover("Батарея", [
    popoverTitle("Батарея"),
    percent,
    popoverHint("Примерно 4 ч 20 мин работы"),
    separator({ width: 232, height: 1 }),
    detailRow("Состояние", "Разряд", 232),
    detailRow("Здоровье", "94%", 232),
    detailRow("Циклы", "182", 232),
    button("power", "Экономия энергии", "batteryCharging", "none", { showLabel: true, on: true }, {
      width: 232,
      height: 30,
      radius: 9,
      gap: 6,
      fontSize: 10,
      background: "rgba(126,226,168,0.1)",
      color: "#8ff0bb",
      borderColor: "rgba(126,226,168,0.22)",
    }, [], "Экономия энергии"),
  ], { width: 262 });
};

const buildNetworkDetailsPopover = (): NodeOf<"popover"> => {
  const toggles = nodeOf("row", "Переключатели", { align: "start" }, {
    width: 240,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    button("toggle", "Wi-Fi", "wifi", "toggleWifi", { on: true, showLabel: true }, {
      width: 112,
      height: 30,
      radius: 9,
      fontSize: 10,
    }, [], "Wi-Fi"),
    button("toggle", "Bluetooth", "bluetooth", "toggleBluetooth", { on: false, showLabel: true }, {
      width: 112,
      height: 30,
      radius: 9,
      fontSize: 10,
    }, [], "Bluetooth"),
  ]);
  return popover("Сеть", [
    popoverTitle("Сеть"),
    popoverHint("HomeNet · Wi-Fi 6 · отлично"),
    detailRow("IP-адрес", "192.168.1.24", 240),
    detailRow("Скорость", "↓ 24.8 · ↑ 3.2", 240),
    toggles,
    button("settings", "Настройки сети", "settings", "openSettings", { showLabel: true }, {
      width: 240,
      height: 30,
      radius: 9,
      fontSize: 10,
    }, [], "Настройки сети"),
  ], { width: 272 });
};

const buildDeviceButton = (name: string, iconName: string, selected: boolean): NodeOf<"button"> => button(
  "device",
  name,
  iconName,
  "none",
  { on: selected, showLabel: true },
  {
    width: 240,
    height: 32,
    radius: 9,
    gap: 7,
    fontSize: 10,
    background: selected ? "rgba(122,162,255,0.14)" : "rgba(255,255,255,0.04)",
    borderColor: selected ? "rgba(122,162,255,0.28)" : "rgba(255,255,255,0.08)",
    color: selected ? "#dfe8ff" : "rgba(238,242,255,0.65)",
  },
  [],
  name,
);

const buildSoundDevicesPopover = (): NodeOf<"popover"> => popover("Звуковые устройства", [
  popoverTitle("Звук"),
  slider("Громкость", 45, "volume", { width: 240 }),
  popoverHint("Устройства вывода"),
  buildDeviceButton("Наушники Infinity Buds", "volume", true),
  buildDeviceButton("Динамики ноутбука", "volume", false),
  buildDeviceButton("HDMI · монитор", "monitor", false),
  button("settings", "Настройки звука", "settings", "openSettings", { showLabel: true }, {
    width: 240,
    height: 30,
    radius: 9,
    fontSize: 10,
  }, [], "Настройки звука"),
], { width: 272 });

const buildClipboardHistoryPopover = (): NodeOf<"popover"> => {
  const entry = (text: string, time: string): NodeOf<"column"> => nodeOf("column", "Запись буфера", {}, {
    width: 270,
    padding: 8,
    gap: 3,
    radius: 9,
    background: "rgba(255,255,255,0.04)",
    borderColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
  }, [
    label(text, "Фрагмент", { fontSize: 9, color: "rgba(238,242,255,0.78)", padding: 0 }),
    label(time, "Время", { fontSize: 8, color: "rgba(238,242,255,0.38)", padding: 0 }),
  ]);
  return popover("Буфер обмена", [
    popoverTitle("Буфер обмена"),
    popoverHint("Последние 3 фрагмента"),
    entry("rgba(122,162,255,0.24)", "2 мин назад"),
    entry("npm run typecheck", "8 мин назад"),
    entry("InfinityOS shell constructor", "14 мин назад"),
    button("clear", "Очистить историю", "trash", "none", { showLabel: true }, {
      width: 270,
      height: 28,
      radius: 8,
      fontSize: 10,
    }, [], "Очистить историю"),
  ], { width: 300 });
};

const buildWorldClockPopover = (): NodeOf<"popover"> => popover("Мировые часы", [
  popoverTitle("Мировые часы"),
  popoverHint("UTC+03:00 · Москва"),
  cityRow("Москва", "12:30", "+03", 240),
  cityRow("Лондон", "09:30", "GMT", 240),
  cityRow("Нью-Йорк", "04:30", "EST", 240),
  cityRow("Токио", "18:30", "JST", 240),
  separator({ width: 240, height: 1 }),
  cityRow("Сан-Франциско", "01:30", "PST", 240),
], { width: 280 });

const buildWeatherRow = (day: string, iconName: string, temp: string): NodeOf<"row"> => nodeOf("row", day, {
  align: "between",
}, {
  width: 240,
  padding: 0,
  gap: 8,
  background: "transparent",
  borderWidth: 0,
}, [
  label(day, "День", { width: 40, fontSize: 9, padding: 0 }),
  iconButton("weather", day, iconName, "none", {}, {
    width: 22,
    height: 22,
    padding: 3,
    background: "transparent",
    borderWidth: 0,
  }),
  label(temp, "Температура", { width: 54, fontSize: 9, fontWeight: 700, padding: 0 }),
]);

const buildWeatherForecastPopover = (): NodeOf<"popover"> => popover("Прогноз погоды", [
  popoverTitle("Погода · Москва"),
  label("☀ 21° · ясно", "Сейчас", { fontSize: 22, fontWeight: 800, padding: 0 }),
  popoverHint("Ощущается как 20° · ветер 3 м/с"),
  separator({ width: 240, height: 1 }),
  buildWeatherRow("Сегодня", "sun", "21° / 12°"),
  buildWeatherRow("Вторник", "cloud", "19° / 11°"),
  buildWeatherRow("Среда", "rain", "16° / 9°"),
  buildWeatherRow("Четверг", "sun", "20° / 10°"),
  button("weather", "Открыть погоду", "cloud", "openApp", { app: "Weather", showLabel: true }, {
    width: 240,
    height: 30,
    radius: 9,
    fontSize: 10,
  }, [], "Открыть погоду"),
], { width: 272 });

const buildPerformancePopover = (): NodeOf<"popover"> => popover("Производительность", [
  popoverTitle("Производительность"),
  slider("CPU", 34, "", { width: 240 }),
  slider("RAM", 58, "", { width: 240 }),
  slider("Диск", 72, "", { width: 240 }),
  popoverHint("Температура 61° · вентилятор 38%"),
  detailRow("Процессов", "184", 240),
], { width: 272 });

const buildQuickNotesPopover = (): NodeOf<"popover"> => {
  const note = (title: string, text: string, accent: string): NodeOf<"column"> => nodeOf("column", title, {}, {
    width: 260,
    padding: 9,
    gap: 4,
    radius: 10,
    background: accent,
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  }, [
    label(title, "Заголовок", { fontSize: 10, fontWeight: 700, padding: 0 }),
    label(text, "Текст", { fontSize: 9, color: "rgba(238,242,255,0.6)", padding: 0 }),
  ]);
  return popover("Быстрые заметки", [
    popoverTitle("Быстрые заметки"),
    note("Панель", "Добавить полку виджетов внизу", "rgba(255,215,120,0.08)"),
    note("Стиль", "Проверить стекло и радиусы", "rgba(122,162,255,0.08)"),
    button("add", "Новая заметка", "plus", "none", { showLabel: true }, {
      width: 260,
      height: 30,
      radius: 9,
      fontSize: 10,
    }, [], "Новая заметка"),
  ], { width: 290 });
};

const buildAppGridPopover = (): NodeOf<"popover"> => {
  const grid = nodeOf("grid", "Приложения", { columns: 4 }, {
    width: 258,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  });
  const apps: readonly [string, string][] = [
    ["Terminal", "terminal"],
    ["Browser", "globe"],
    ["Files", "folder"],
    ["Notes", "doc"],
    ["Music", "play"],
    ["Photos", "camera"],
    ["Settings", "settings"],
    ["Mail", "mail"],
  ];
  for (const [name, glyph] of apps) {
    grid.children.push(appButton(name, glyph, { width: 50, height: 50, radius: 14 }));
  }
  return popover("Все приложения", [
    popoverTitle("Все приложения"),
    grid,
    button("search", "Поиск приложений", "search", "openLauncher", { showLabel: true }, {
      width: 258,
      height: 30,
      radius: 9,
      fontSize: 10,
      extra: "justify-content:flex-start;",
    }, [], "Поиск приложений…"),
  ], { width: 290 });
};

const buildCalendarAgendaPopover = (): NodeOf<"popover"> => {
  const agenda = (time: string, title: string): NodeOf<"row"> => nodeOf("row", title, { align: "start" }, {
    width: 260,
    padding: 0,
    gap: 8,
    background: "transparent",
    borderWidth: 0,
  }, [
    label(time, "Время", { width: 36, fontSize: 9, fontWeight: 700, color: "#a9c0ff", padding: 0 }),
    label(title, "Событие", { fontSize: 9, color: "rgba(238,242,255,0.72)", padding: 0 }),
  ]);
  return popover("Календарь", [
    popoverTitle("Сегодня · 30 ноября"),
    popoverHint("Вторник · 3 события"),
    separator({ width: 260, height: 1 }),
    agenda("10:00", "Созвон команды"),
    agenda("13:30", "Ревью shell-конструктора"),
    agenda("18:00", "Спринт-демо"),
    button("calendar", "Открыть календарь", "calendar", "openApp", { app: "Calendar", showLabel: true }, {
      width: 260,
      height: 30,
      radius: 9,
      fontSize: 10,
    }, [], "Открыть календарь"),
  ], { width: 290 });
};

// ---------------------------------------------------------------------------
// Window and titlebar pieces
// ---------------------------------------------------------------------------

const buildTitlebarGlass = (): NodeOf<"row"> => nodeOf("row", "Стеклянный заголовок", {}, {
  width: 520,
  height: 44,
  padding: 8,
  gap: 10,
  radius: 14,
  background: "rgba(10, 14, 23, 0.82)",
  borderColor: "rgba(255,255,255,0.12)",
  borderWidth: 1,
  blur: 24,
}, [
  buildTrafficLights(),
  label("Infinity — конструктор", "Заголовок", {
    fontSize: 11,
    fontWeight: 600,
    padding: 0,
  }),
  spacer(),
  iconButton("more", "Меню", "more", "none", {}, {
    width: 24,
    height: 24,
    background: "transparent",
    borderWidth: 0,
  }),
]);

const buildTitlebarActions = (): NodeOf<"row"> => nodeOf("row", "Действия окна", {}, {
  width: 130,
  height: 30,
  padding: 0,
  gap: 4,
  background: "transparent",
  borderWidth: 0,
}, [
  iconButton("window", "Свернуть", "minus", "none", {}, {
    width: 26,
    height: 24,
    padding: 4,
    radius: 6,
    background: "transparent",
    borderWidth: 0,
  }),
  iconButton("window", "Развернуть", "maximize", "none", {}, {
    width: 26,
    height: 24,
    padding: 4,
    radius: 6,
    background: "transparent",
    borderWidth: 0,
  }),
  button("window", "Закрыть", "close", "none", {}, {
    ...WIDGET_STYLE,
    width: 26,
    height: 24,
    padding: 4,
    radius: 6,
    color: "#ff9b9b",
    background: "rgba(255,95,95,0.12)",
    borderWidth: 0,
  }),
]);

const buildTitlebarTabs = (): NodeOf<"row"> => {
  const value = nodeOf("row", "Вкладки окна", {}, {
    width: 420,
    height: 38,
    padding: 4,
    gap: 4,
    radius: 10,
    background: "rgba(255,255,255,0.035)",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
  });
  const tabs = ["Конструктор", "Макет", "Просмотр"];
  for (let index = 0; index < tabs.length; index += 1) {
    const tab = tabs[index] ?? "";
    value.children.push(button("tab", tab, "", "none", { showLabel: true }, {
      width: 120,
      height: 28,
      radius: 7,
      padding: 4,
      fontSize: 9,
      borderWidth: 0,
      background: index === 0 ? "rgba(122,162,255,0.22)" : "transparent",
      color: index === 0 ? "#ffffff" : "rgba(238,242,255,0.55)",
    }, [], tab));
  }
  value.children.push(iconButton("plus", "Новая вкладка", "plus", "none", {}, {
    width: 26,
    height: 26,
    padding: 4,
    background: "transparent",
    borderWidth: 0,
  }));
  return value;
};

const buildTitlebarAddress = (): NodeOf<"row"> => nodeOf("row", "Адресная строка", {}, {
  width: 460,
  height: 36,
  padding: 5,
  gap: 5,
  radius: 10,
  background: "rgba(255,255,255,0.04)",
  borderColor: "rgba(255,255,255,0.08)",
  borderWidth: 1,
}, [
  iconButton("back", "Назад", "chevronLeft", "none", {}, {
    width: 26,
    height: 26,
    padding: 4,
    background: "transparent",
    borderWidth: 0,
  }),
  iconButton("forward", "Вперёд", "chevronRight", "none", {}, {
    width: 26,
    height: 26,
    padding: 4,
    background: "transparent",
    borderWidth: 0,
  }),
  iconButton("reload", "Обновить", "refresh", "none", {}, {
    width: 26,
    height: 26,
    padding: 4,
    background: "transparent",
    borderWidth: 0,
  }),
  label("infinityos://domicile/shell", "Адрес", {
    width: 300,
    height: 26,
    padding: 4,
    radius: 6,
    fontSize: 9,
    color: "rgba(238,242,255,0.62)",
    background: "rgba(0,0,0,0.18)",
  }),
  iconButton("star", "В закладки", "star", "none", {}, {
    width: 26,
    height: 26,
    padding: 4,
    background: "transparent",
    borderWidth: 0,
  }),
]);

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------

const group = (
  key: string,
  nameRu: string,
  nameEn: string,
  items: ScLibraryItem[],
): ScLibraryGroup => ({ key, nameRu, nameEn, items });

const item = <T extends ScNodeType>(
  key: string,
  nameRu: string,
  nameEn: string,
  iconName: string,
  type: T,
  descriptionRu: string,
  descriptionEn: string,
  create: () => NodeOf<T>,
): ScLibraryItem => ({
  key,
  nameRu,
  nameEn,
  icon: iconName,
  type,
  descriptionRu,
  descriptionEn,
  create,
});

export const EXTRA_LIBRARY: readonly ScLibraryGroup[] = [
  group("extra-panels", "Панели и доки", "Panels & docks", [
    item(
      "floating-panel",
      "Плавающая панель",
      "Floating panel",
      "panelLeft",
      "panel",
      "Компактная стеклянная панель по центру сверху",
      "Compact glass panel centred at the top",
      buildFloatingPanel,
    ),
    item(
      "widget-shelf",
      "Полка виджетов",
      "Widget shelf",
      "layers",
      "panel",
      "Нижняя полка с погодой, плеером и зарядом",
      "Bottom shelf with weather, player and charge",
      buildWidgetShelf,
    ),
    item(
      "side-rail",
      "Боковой рельс",
      "Side rail",
      "columns",
      "panel",
      "Вертикальный рельс приложений слева",
      "Vertical application rail on the left",
      buildSideRail,
    ),
    item(
      "minimal-top-bar",
      "Минимальный верхний бар",
      "Minimal top bar",
      "minus",
      "panel",
      "Тонкая строка статуса без лишних элементов",
      "Thin status line with minimal chrome",
      buildMinimalTopBar,
    ),
    item(
      "gaming-bar",
      "Игровая панель",
      "Gaming bar",
      "activity",
      "panel",
      "Нижняя панель с нагрузкой, FPS и временем",
      "Bottom bar with load, FPS and clock",
      buildGamingBar,
    ),
    item(
      "vertical-rail",
      "Вертикальный рельс",
      "Vertical rail",
      "columns",
      "panel",
      "Правый рельс быстрых переключателей",
      "Right rail of quick toggles",
      buildVerticalRail,
    ),
    item(
      "smart-dock",
      "Умный док",
      "Smart dock",
      "apps",
      "dock",
      "Док с приложениями и системными действиями",
      "Dock with apps and system actions",
      buildSmartDock,
    ),
    item(
      "compact-dock",
      "Компактный док",
      "Compact dock",
      "grid",
      "dock",
      "Небольшой док из четырёх приложений",
      "Small four-app dock",
      buildCompactDock,
    ),
  ]),
  group("extra-containers", "Контейнеры", "Containers", [
    item(
      "glass-card",
      "Стеклянная карточка",
      "Glass card",
      "layers",
      "column",
      "Карточка с шапкой, описанием и действиями",
      "Card with header, description and actions",
      buildGlassCard,
    ),
    item(
      "stack",
      "Стопка",
      "Stack",
      "menu",
      "column",
      "Вертикальный список связанных элементов",
      "Vertical stack of related items",
      buildStack,
    ),
    item(
      "scroll-area",
      "Прокручиваемая область",
      "Scroll area",
      "swap",
      "column",
      "Контейнер с прокруткой для длинных списков",
      "Scrollable container for long lists",
      buildScrollArea,
    ),
    item(
      "split-row",
      "Разделённая строка",
      "Split row",
      "columns",
      "row",
      "Две колонки в одной строке",
      "Two columns in a single row",
      buildSplitRow,
    ),
    item(
      "toolbar",
      "Тулбар",
      "Toolbar",
      "menu",
      "row",
      "Горизонтальная панель инструментов",
      "Horizontal toolbar",
      buildToolbar,
    ),
    item(
      "section",
      "Секция",
      "Section",
      "layers",
      "column",
      "Секция с заголовком и разделителем",
      "Section with header and divider",
      buildSection,
    ),
    item(
      "tabs-strip",
      "Полоса вкладок",
      "Tabs strip",
      "columns",
      "row",
      "Полоса вкладок с активным состоянием",
      "Tab strip with an active state",
      buildTabsStrip,
    ),
    item(
      "free-canvas",
      "Свободный холст",
      "Free canvas",
      "grid",
      "free",
      "Холст со свободным размещением и сеткой",
      "Grid-backed canvas with free placement",
      buildFreeCanvas,
    ),
    item(
      "tile-board",
      "Плиточная доска",
      "Tile board",
      "grid",
      "grid",
      "Сетка плиток для быстрых ссылок",
      "Tile grid for quick links",
      buildTileBoard,
    ),
  ]),
  group("extra-widgets", "Виджеты", "Widgets", [
    item(
      "analog-clock",
      "Аналоговые часы",
      "Analog clock",
      "clock",
      "column",
      "Круглый циферблат со стрелками",
      "Round clock face with hands",
      buildAnalogClock,
    ),
    item(
      "digital-clock",
      "Цифровые часы",
      "Digital clock",
      "clock",
      "label",
      "Крупное время с привязкой к часам",
      "Large clock bound to the system time",
      buildDigitalClock,
    ),
    item(
      "date-card",
      "Карточка даты",
      "Date card",
      "calendar",
      "column",
      "День, число и месяц одним блоком",
      "Weekday, day and month in one block",
      buildDateCard,
    ),
    item(
      "world-clock",
      "Мировые часы",
      "World clock",
      "globe",
      "column",
      "Время в четырёх городах",
      "Time in four cities",
      buildWorldClock,
    ),
    item(
      "weather-current",
      "Погода сейчас",
      "Current weather",
      "sun",
      "column",
      "Текущая погода и детали",
      "Current conditions and details",
      buildWeatherCurrent,
    ),
    item(
      "weather-forecast",
      "Прогноз погоды",
      "Weather forecast",
      "cloud",
      "row",
      "Прогноз на четыре дня",
      "Four-day forecast",
      buildWeatherForecast,
    ),
    item(
      "cpu-gauge",
      "Загрузка CPU",
      "CPU gauge",
      "chip",
      "slider",
      "Индикатор загрузки процессора",
      "Processor load indicator",
      buildCpuGauge,
    ),
    item(
      "ram-gauge",
      "Загрузка RAM",
      "RAM gauge",
      "database",
      "slider",
      "Индикатор использования памяти",
      "Memory usage indicator",
      buildRamGauge,
    ),
    item(
      "disk-gauge",
      "Загрузка диска",
      "Disk gauge",
      "database",
      "slider",
      "Индикатор занятости диска",
      "Disk usage indicator",
      buildDiskGauge,
    ),
    item(
      "network-speed",
      "Скорость сети",
      "Network speed",
      "activity",
      "column",
      "Скорость загрузки и отдачи",
      "Download and upload speed",
      buildNetworkSpeed,
    ),
    item(
      "vpn-toggle",
      "VPN",
      "VPN toggle",
      "shield",
      "button",
      "Индикатор защищённого соединения",
      "Secure connection indicator",
      buildVpnToggle,
    ),
    item(
      "battery-ring",
      "Кольцо батареи",
      "Battery ring",
      "battery",
      "column",
      "Круговой индикатор заряда",
      "Circular battery indicator",
      buildBatteryRing,
    ),
    item(
      "charging-status",
      "Статус зарядки",
      "Charging status",
      "batteryCharging",
      "column",
      "Статус зарядки с условием отображения",
      "Charging status with a visibility condition",
      buildChargingStatus,
    ),
    item(
      "now-playing",
      "Сейчас играет",
      "Now playing",
      "play",
      "column",
      "Компактная карточка трека",
      "Compact now-playing card",
      buildNowPlaying,
    ),
    item(
      "media-controls",
      "Управление медиа",
      "Media controls",
      "pause",
      "row",
      "Предыдущий, играть, следующий",
      "Previous, play, next",
      buildMediaControls,
    ),
    item(
      "notification-badge",
      "Уведомления",
      "Notification badge",
      "bell",
      "button",
      "Счётчик уведомлений с поповером",
      "Notification counter with popover",
      buildNotificationBadge,
    ),
    item(
      "clipboard-widget",
      "Буфер обмена",
      "Clipboard",
      "clipboard",
      "button",
      "Быстрый доступ к буферу обмена",
      "Quick access to clipboard history",
      buildClipboardWidget,
    ),
    item(
      "screen-record",
      "Запись экрана",
      "Screen record",
      "camera",
      "button",
      "Индикатор записи экрана",
      "Screen recording indicator",
      buildScreenRecord,
    ),
    item(
      "screenshot-widget",
      "Снимок экрана",
      "Screenshot",
      "crop",
      "button",
      "Кнопка снимка экрана",
      "Screenshot button",
      buildScreenshotWidget,
    ),
    item(
      "workspace-dots",
      "Рабочие столы",
      "Workspace dots",
      "layers",
      "row",
      "Переключатель рабочих столов",
      "Workspace switcher dots",
      buildWorkspaceDots,
    ),
    item(
      "window-title",
      "Заголовок окна",
      "Window title",
      "doc",
      "label",
      "Заголовок активного окна",
      "Active window title",
      buildWindowTitle,
    ),
    item(
      "traffic-lights",
      "Светофор окна",
      "Traffic lights",
      "close",
      "row",
      "Красная, жёлтая и зелёная кнопки",
      "Red, yellow and green window buttons",
      buildTrafficLights,
    ),
    item(
      "system-tray",
      "Системный трей",
      "System tray",
      "tray",
      "row",
      "Wi-Fi, звук, батарея и часы",
      "Wi-Fi, sound, battery and clock",
      buildSystemTray,
    ),
    item(
      "user-avatar",
      "Аватар пользователя",
      "User avatar",
      "user",
      "button",
      "Аватар с инициалами пользователя",
      "User avatar with initials",
      buildUserAvatar,
    ),
    item(
      "quick-note",
      "Быстрая заметка",
      "Quick note",
      "doc",
      "column",
      "Небольшая заметка на рабочем столе",
      "Small desktop note",
      buildQuickNote,
    ),
    item(
      "search-field",
      "Поле поиска",
      "Search field",
      "search",
      "button",
      "Поле поиска приложений",
      "Application search field",
      buildSearchField,
    ),
    item(
      "app-grid",
      "Сетка приложений",
      "App grid",
      "apps",
      "grid",
      "Сетка из восьми приложений",
      "Grid of eight applications",
      buildAppGrid,
    ),
    item(
      "volume-slider",
      "Слайдер громкости",
      "Volume slider",
      "volume",
      "slider",
      "Громкость с привязкой к состоянию",
      "Volume bound to the shell state",
      buildVolumeSlider,
    ),
    item(
      "brightness-slider",
      "Слайдер яркости",
      "Brightness slider",
      "sun",
      "slider",
      "Яркость с привязкой к состоянию",
      "Brightness bound to the shell state",
      buildBrightnessSlider,
    ),
    item(
      "mini-calendar",
      "Мини-календарь",
      "Mini calendar",
      "calendar",
      "column",
      "Компактный месяц с выделенным днём",
      "Compact month with a highlighted day",
      buildMiniCalendar,
    ),
    item(
      "dnd-widget",
      "Не беспокоить",
      "Do not disturb",
      "moon",
      "button",
      "Переключатель режима тишины",
      "Do-not-disturb toggle",
      buildDndWidget,
    ),
    item(
      "night-widget",
      "Ночной свет",
      "Night light",
      "sun",
      "button",
      "Тёплый фильтр экрана",
      "Warm screen filter toggle",
      buildNightWidget,
    ),
    item(
      "theme-widget",
      "Тема",
      "Theme",
      "moon",
      "button",
      "Переключение тёмной темы",
      "Dark theme toggle",
      buildThemeWidget,
    ),
    item(
      "lock-widget",
      "Блокировка",
      "Lock",
      "lock",
      "button",
      "Быстрая блокировка сеанса",
      "Quick session lock",
      buildLockWidget,
    ),
    item(
      "power-widget",
      "Питание",
      "Power",
      "power",
      "button",
      "Меню завершения работы",
      "Power menu",
      buildPowerWidget,
    ),
  ]),
  group("extra-popovers", "Поповеры", "Popovers", [
    item(
      "popover-battery-details",
      "Детали батареи",
      "Battery details",
      "battery",
      "popover",
      "Заряд, здоровье и энергосбережение",
      "Charge, health and power saving",
      buildBatteryDetailsPopover,
    ),
    item(
      "popover-network-details",
      "Детали сети",
      "Network details",
      "wifi",
      "popover",
      "IP-адрес, скорость и переключатели",
      "IP address, speed and toggles",
      buildNetworkDetailsPopover,
    ),
    item(
      "popover-sound-devices",
      "Звуковые устройства",
      "Sound devices",
      "volume",
      "popover",
      "Громкость и выбор выхода",
      "Volume and output selection",
      buildSoundDevicesPopover,
    ),
    item(
      "popover-clipboard-history",
      "История буфера",
      "Clipboard history",
      "clipboard",
      "popover",
      "Последние скопированные фрагменты",
      "Recently copied fragments",
      buildClipboardHistoryPopover,
    ),
    item(
      "popover-world-clock",
      "Мировые часы",
      "World clock",
      "globe",
      "popover",
      "Время в пяти городах",
      "Time in five cities",
      buildWorldClockPopover,
    ),
    item(
      "popover-weather-forecast",
      "Прогноз погоды",
      "Weather forecast",
      "cloud",
      "popover",
      "Погода на четыре дня",
      "Four-day weather outlook",
      buildWeatherForecastPopover,
    ),
    item(
      "popover-performance",
      "Производительность",
      "Performance",
      "gauge",
      "popover",
      "CPU, RAM и диск с деталями",
      "CPU, RAM and disk details",
      buildPerformancePopover,
    ),
    item(
      "popover-quick-notes",
      "Быстрые заметки",
      "Quick notes",
      "doc",
      "popover",
      "Заметки на рабочем столе",
      "Desktop notes",
      buildQuickNotesPopover,
    ),
    item(
      "popover-app-grid",
      "Все приложения",
      "Application grid",
      "apps",
      "popover",
      "Полная сетка приложений",
      "Full application grid",
      buildAppGridPopover,
    ),
    item(
      "popover-calendar-agenda",
      "Повестка дня",
      "Calendar agenda",
      "calendar",
      "popover",
      "События на сегодня",
      "Today's events",
      buildCalendarAgendaPopover,
    ),
  ]),
  group("extra-windows", "Окна и заголовки", "Windows & titlebars", [
    item(
      "titlebar-glass",
      "Стеклянный заголовок",
      "Glass titlebar",
      "monitor",
      "row",
      "Заголовок окна со светофором и меню",
      "Window titlebar with traffic lights and menu",
      buildTitlebarGlass,
    ),
    item(
      "titlebar-actions",
      "Действия окна",
      "Window actions",
      "maximize",
      "row",
      "Свернуть, развернуть и закрыть",
      "Minimize, maximize and close",
      buildTitlebarActions,
    ),
    item(
      "titlebar-tabs",
      "Вкладки окна",
      "Window tabs",
      "columns",
      "row",
      "Вкладки с активным состоянием",
      "Tabs with an active state",
      buildTitlebarTabs,
    ),
    item(
      "titlebar-address",
      "Адресная строка",
      "Address bar",
      "globe",
      "row",
      "Навигация и адрес приложения",
      "Navigation and application address",
      buildTitlebarAddress,
    ),
  ]),
];
