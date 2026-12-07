/**
 * Lock-screen templates for the shell constructor.
 *
 * The visual tree is a normal constructor document with `screen: "lock"`.
 * `doc.lock` carries the presentation values that can be applied to the live
 * lock screen, so saving a theme never touches authentication or user content.
 */
import type { LockDesignId } from "./core";
import { lockDesignPatch } from "./lock-designs";
import {
  DEFAULT_DISPLAY,
  DEFAULT_LOCK_SETTINGS,
  createNode,
  makeButton,
  makeLabel,
  makeSpacer,
  type ScDoc,
  type ScLockSettings,
  type ScNode,
  type ScTemplate,
} from "./shell-constructor-model";

const patchFor = (id: LockDesignId): ScLockSettings => ({
  ...DEFAULT_LOCK_SETTINGS,
  ...lockDesignPatch(id),
});

const clockLabel = (accent: string): ScNode => {
  const clock = makeLabel("09:41", "Часы", {
    height: 108,
    color: "#f6f8ff",
    fontSize: 88,
    fontWeight: 700,
    letterSpacing: -3,
    textAlign: "center",
    whiteSpace: "nowrap",
  });
  clock.props.bind = "clock";
  clock.props.seconds = true;
  clock.props.showIcon = false;
  clock.style.extra = `font-variant-numeric:tabular-nums;text-shadow:0 10px 40px rgba(0,0,0,0.35)`;
  void accent;
  return clock;
};

const dateLabel = (): ScNode => {
  const date = makeLabel("Понедельник, 1 декабря", "Дата", {
    height: 26,
    color: "rgba(236,242,255,0.72)",
    fontSize: 15,
    fontWeight: 500,
    textAlign: "center",
    whiteSpace: "nowrap",
  });
  date.props.bind = "date";
  date.props.showIcon = false;
  return date;
};

const avatarLabel = (accent: string): ScNode =>
  makeLabel("IN", "Аватар", {
    width: 76,
    height: 76,
    radius: 38,
    background: `linear-gradient(145deg, color-mix(in srgb, ${accent} 82%, #ffffff 18%), color-mix(in srgb, ${accent} 58%, #111827 42%))`,
    color: "#ffffff",
    fontSize: 24,
    fontWeight: 700,
    textAlign: "center",
    justifyContent: "center",
    alignItems: "center",
    borderColor: "rgba(255,255,255,0.26)",
    borderWidth: 1,
    shadow: `0 14px 40px color-mix(in srgb, ${accent} 34%, transparent)`,
  });

const userNameLabel = (): ScNode =>
  makeLabel("Infinity", "Имя пользователя", {
    height: 26,
    color: "#f4f7ff",
    fontSize: 17,
    fontWeight: 600,
    textAlign: "center",
  });

const passwordRow = (accent: string): ScNode => {
  const row = createNode("row", "Поле пароля", {}, {
    width: 360,
    height: 50,
    padding: 6,
    paddingLeft: 16,
    gap: 8,
    radius: 15,
    background: "rgba(255,255,255,0.075)",
    borderColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "space-between",
  });
  const hint = makeLabel("Введите пароль", "Подсказка пароля", {
    color: "rgba(232,239,255,0.52)",
    fontSize: 13,
    fontWeight: 500,
  });
  const submit = makeButton("lock-submit", "Разблокировать", "lock", "lock", {
    showLabel: false,
  }, {
    width: 38,
    height: 38,
    radius: 11,
    background: `linear-gradient(145deg, ${accent}, color-mix(in srgb, ${accent} 62%, #0b1120 38%))`,
    borderColor: "rgba(255,255,255,0.24)",
    borderWidth: 1,
    color: "#ffffff",
  });
  row.children.push(hint, makeSpacer(), submit);
  return row;
};

const notificationPill = (): ScNode => {
  const pill = makeButton("lock-notifications", "Уведомления", "bell", "none", { count: 3, showLabel: false }, {
    width: 76,
    height: 38,
    radius: 13,
    background: "rgba(12,17,29,0.58)",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    color: "#eef2ff",
  });
  return pill;
};

const actionsRow = (accent: string): ScNode => {
  const row = createNode("row", "Действия блокировки", {}, {
    gap: 8,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
    justifyContent: "center",
  });
  const action = (name: string, iconName: string, actionName: string): ScNode =>
    makeButton("lock-action", name, iconName, actionName, { showLabel: false }, {
      width: 40,
      height: 40,
      radius: 12,
      background: "rgba(255,255,255,0.06)",
      borderColor: "rgba(255,255,255,0.10)",
      borderWidth: 1,
      color: "rgba(238,244,255,0.78)",
    });
  row.children.push(
    action("Сон", "moon", "lock"),
    action("Перезапуск", "restart", "restart"),
    action("Выключение", "power", "power"),
  );
  void accent;
  return row;
};

const widgetCard = (title: string, body: ScNode, accent: string): ScNode => {
  const card = createNode("column", title, {}, {
    width: 340,
    padding: 16,
    gap: 8,
    radius: 18,
    background: "rgba(10,15,26,0.58)",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    blur: 22,
  });
  const head = makeLabel(title, `${title} — заголовок`, {
    color: "rgba(226,235,255,0.58)",
    fontSize: 11,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  });
  card.children.push(head, body);
  void accent;
  return card;
};

const mediaCard = (accent: string): ScNode => {
  const body = createNode("column", "Медиа", {}, {
    gap: 8,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
  });
  const title = makeLabel("Infinity Dreams", "Трек", {
    color: "#f2f6ff",
    fontSize: 15,
    fontWeight: 600,
  });
  title.props.bind = "media-title";
  const controls = createNode("row", "Управление", {}, {
    gap: 6,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
  });
  const control = (name: string, iconName: string, actionName: string): ScNode =>
    makeButton("media-control", name, iconName, actionName, { showLabel: false }, {
      width: 34,
      height: 34,
      radius: 10,
      background: "rgba(255,255,255,0.07)",
      borderColor: "rgba(255,255,255,0.10)",
      borderWidth: 1,
      color: "#eef2ff",
    });
  controls.children.push(
    control("Предыдущий", "previous", "mediaPrev"),
    control("Играть", "play", "mediaPlay"),
    control("Следующий", "next", "mediaNext"),
  );
  body.children.push(title, controls);
  return widgetCard("Медиа", body, accent);
};

const batteryCard = (): ScNode => {
  const body = createNode("column", "Батарея", {}, {
    gap: 4,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
  });
  const value = makeLabel("76%", "Заряд", {
    color: "#f2f6ff",
    fontSize: 26,
    fontWeight: 700,
  });
  value.props.bind = "battery";
  const hint = makeLabel("Заряд и питание", "Подпись заряда", {
    color: "rgba(226,235,255,0.54)",
    fontSize: 11,
    fontWeight: 500,
  });
  body.children.push(value, hint);
  return widgetCard("Питание", body, "#7aa2ff");
};

const weatherCard = (): ScNode => {
  const body = createNode("row", "Погода", {}, {
    gap: 10,
    padding: 0,
    background: "transparent",
    borderWidth: 0,
    alignItems: "center",
  });
  const iconLabel = makeLabel("☀", "Иконка погоды", {
    width: 44,
    height: 44,
    radius: 13,
    background: "rgba(255,255,255,0.07)",
    color: "#ffd79a",
    fontSize: 22,
    textAlign: "center",
    justifyContent: "center",
    alignItems: "center",
  });
  const value = makeLabel("21°", "Температура", {
    color: "#f2f6ff",
    fontSize: 24,
    fontWeight: 700,
  });
  value.props.bind = "weather";
  body.children.push(iconLabel, value);
  return widgetCard("Погода", body, "#ffd79a");
};

const stage = (): ScNode => {
  const root = createNode("free", "Слой блокировки", {}, {
    padding: 0,
    gap: 0,
    background: "transparent",
    borderWidth: 0,
  });
  return root;
};

const buildLockDoc = (key: string): ScDoc => {
  const meta =
    key === "lock-minimal"
      ? ("minimal" as const)
      : key === "lock-aurora"
        ? ("aurora" as const)
        : key === "lock-photo"
          ? ("photo" as const)
          : ("infinity" as const);
  const settings = patchFor(meta);
  const accent =
    meta === "aurora" ? "#8ea7ff" : meta === "minimal" ? "#aab4c8" : meta === "photo" ? "#d7e2ff" : "#7aa2ff";
  const split = settings.lockLayout === "split" && settings.lockShowWidgets;

  const root = createNode("desktop", "Экран блокировки", {}, {
    background:
      meta === "minimal"
        ? "linear-gradient(160deg, #05070c 0%, #0b0f18 60%, #05070c 100%)"
        : meta === "aurora"
          ? "radial-gradient(70% 80% at 22% 30%, rgba(122,162,255,0.46), transparent 62%), radial-gradient(60% 70% at 82% 64%, rgba(255,141,107,0.26), transparent 60%), linear-gradient(145deg, #0a1224 0%, #0b1020 46%, #05080f 100%)"
          : meta === "photo"
            ? "radial-gradient(80% 90% at 30% 20%, rgba(255,183,140,0.22), transparent 58%), radial-gradient(70% 80% at 78% 72%, rgba(100,138,255,0.26), transparent 62%), linear-gradient(160deg, #18202f 0%, #0a0e17 58%, #05070c 100%)"
            : "radial-gradient(70% 70% at 76% 22%, rgba(255,157,122,0.20), transparent 62%), radial-gradient(65% 65% at 20% 80%, rgba(122,162,255,0.26), transparent 62%), linear-gradient(145deg, #101b31 0%, #0a1120 42%, #060a13 100%)",
    color: "#f2f6ff",
  });

  const layer = stage();
  layer.x = 0;
  layer.y = 0;
  layer.style.width = DEFAULT_DISPLAY.width;
  layer.style.height = DEFAULT_DISPLAY.height;

  const clockCard = createNode("column", "Часы и вход", {}, {
    width: split ? 640 : 600,
    padding: split ? 34 : 30,
    gap: 12,
    radius: 34,
    background: meta === "minimal" ? "transparent" : "rgba(8,13,24,0.46)",
    borderColor: meta === "minimal" ? "transparent" : "rgba(255,255,255,0.12)",
    borderWidth: meta === "minimal" ? 0 : 1,
    blur: meta === "minimal" ? 0 : Math.round(settings.lockBlur / 2),
    shadow: meta === "minimal" ? "none" : "0 30px 90px rgba(0,0,0,0.32)",
    alignItems: "center",
    justifyContent: "center",
  });
  clockCard.x = split ? 96 : 420;
  clockCard.y = split ? 150 : 132;
  if (meta === "photo") {
    clockCard.x = 96;
    clockCard.y = 512;
    clockCard.style.background = "rgba(6,10,18,0.56)";
    clockCard.style.width = 560;
  }
  if (settings.lockShowAvatar) clockCard.children.push(avatarLabel(accent));
  if (settings.lockShowUser) clockCard.children.push(userNameLabel());
  if (settings.lockShowClock) clockCard.children.push(clockLabel(accent));
  if (settings.lockShowDate) clockCard.children.push(dateLabel());
  clockCard.children.push(passwordRow(accent));
  if (settings.lockShowActions) clockCard.children.push(actionsRow(accent));

  layer.children.push(clockCard);
  if (split) {
    const widgets = createNode("column", "Виджеты блокировки", {}, {
      width: 360,
      gap: 12,
      padding: 0,
      background: "transparent",
      borderWidth: 0,
    });
    widgets.x = 900;
    widgets.y = 170;
    widgets.children.push(mediaCard(accent), batteryCard(), weatherCard());
    layer.children.push(widgets);
  }
  if (settings.lockShowNotifications) {
    layer.children.push(notificationPill());
    const pill = layer.children[layer.children.length - 1];
    if (pill !== undefined) {
      pill.x = 1290;
      pill.y = 46;
    }
  }
  root.children.push(layer);

  return {
    version: 1,
    screen: "lock",
    display: { ...DEFAULT_DISPLAY, name: "Lock screen" },
    lock: settings,
    root,
  };
};

export const LOCK_TEMPLATES: readonly ScTemplate[] = [
  {
    key: "lock-infinity",
    nameRu: "Infinity",
    nameEn: "Infinity",
    descriptionRu: "Стекло, орбы и центральные часы",
    descriptionEn: "Glass, orbs and a centred clock",
    icon: "infinity",
    screen: "lock",
    create: () => buildLockDoc("lock-infinity"),
  },
  {
    key: "lock-minimal",
    nameRu: "Минимал",
    nameEn: "Minimal",
    descriptionRu: "Тёмный фон и только часы с паролем",
    descriptionEn: "Dark field with just the clock and password",
    icon: "moon",
    screen: "lock",
    create: () => buildLockDoc("lock-minimal"),
  },
  {
    key: "lock-aurora",
    nameRu: "Аврора",
    nameEn: "Aurora",
    descriptionRu: "Часы слева, виджеты справа, акцентные блики",
    descriptionEn: "Clock on the left, widgets on the right, accent washes",
    icon: "spark",
    screen: "lock",
    create: () => buildLockDoc("lock-aurora"),
  },
  {
    key: "lock-photo",
    nameRu: "Фото",
    nameEn: "Photo",
    descriptionRu: "Обои без блюра и компактная карточка снизу слева",
    descriptionEn: "Unblurred wallpaper and a compact card at the lower left",
    icon: "star",
    screen: "lock",
    create: () => buildLockDoc("lock-photo"),
  },
];

export const createLockTemplateDoc = (key: string): ScDoc =>
  (LOCK_TEMPLATES.find((entry) => entry.key === key) ?? LOCK_TEMPLATES[0])?.create() ??
  buildLockDoc("lock-infinity");
