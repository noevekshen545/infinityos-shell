import type { LockDesignId, Settings } from "./core";

/**
 * The presentation keys a built-in lock-screen preset may change.
 *
 * Widget selection, the lock title, the clock format, language, accent and
 * every authentication field stay out of this type on purpose: a preset is a
 * look, not user content and never an unlock path.
 */
export type LockDesignPatch = Pick<
  Settings,
  | "lockBackground"
  | "lockBlur"
  | "lockDim"
  | "lockLayout"
  | "lockShowClock"
  | "lockShowDate"
  | "lockShowUser"
  | "lockShowAvatar"
  | "lockClockSeconds"
  | "lockShowWidgets"
  | "lockShowActions"
  | "lockShowNotifications"
>;

export type LockDesignMeta = {
  id: LockDesignId;
  nameRu: string;
  nameEn: string;
  descriptionRu: string;
  descriptionEn: string;
  accent: string;
  patch: LockDesignPatch;
};

const INFINITY: LockDesignMeta = {
  id: "infinity",
  nameRu: "Infinity",
  nameEn: "Infinity",
  descriptionRu: "Мягкое стекло, орбы и тонкая сетка. Исходный вид InfinityOS.",
  descriptionEn: "Soft glass, orbs and a fine grid. The original InfinityOS look.",
  accent: "#7aa2ff",
  patch: {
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
  },
};

const MINIMAL: LockDesignMeta = {
  id: "minimal",
  nameRu: "Минимал",
  nameEn: "Minimal",
  descriptionRu: "Тёмный фон, крупные часы и только поле пароля. Без виджетов и аватара.",
  descriptionEn: "Dark field, large clock and only the password box. No widgets or avatar.",
  accent: "#aab4c8",
  patch: {
    lockBackground: "dark",
    lockBlur: 0,
    lockDim: 10,
    lockLayout: "center",
    lockShowClock: true,
    lockShowDate: true,
    lockShowUser: false,
    lockShowAvatar: false,
    lockClockSeconds: false,
    lockShowWidgets: false,
    lockShowActions: true,
    lockShowNotifications: false,
  },
};

const AURORA: LockDesignMeta = {
  id: "aurora",
  nameRu: "Аврора",
  nameEn: "Aurora",
  descriptionRu: "Глубокий градиент, акцентные блики и часы слева, виджеты справа.",
  descriptionEn: "Deep gradient, accent washes, clock on the left and widgets on the right.",
  accent: "#8ea7ff",
  patch: {
    lockBackground: "accent",
    lockBlur: 44,
    lockDim: 22,
    lockLayout: "split",
    lockShowClock: true,
    lockShowDate: true,
    lockShowUser: true,
    lockShowAvatar: true,
    lockClockSeconds: true,
    lockShowWidgets: true,
    lockShowActions: true,
    lockShowNotifications: true,
  },
};

const PHOTO: LockDesignMeta = {
  id: "photo",
  nameRu: "Фото",
  nameEn: "Photo",
  descriptionRu: "Обои без блюра, тёмная подложка и компактные часы снизу слева.",
  descriptionEn: "Unblurred wallpaper, a dark scrim and a compact clock at the lower left.",
  accent: "#d7e2ff",
  patch: {
    lockBackground: "wallpaper",
    lockBlur: 0,
    lockDim: 44,
    lockLayout: "center",
    lockShowClock: true,
    lockShowDate: true,
    lockShowUser: false,
    lockShowAvatar: false,
    lockClockSeconds: false,
    lockShowWidgets: false,
    lockShowActions: true,
    lockShowNotifications: false,
  },
};

export const LOCK_DESIGN_META: readonly LockDesignMeta[] = [
  INFINITY,
  MINIMAL,
  AURORA,
  PHOTO,
];

export const lockDesignById = (id: LockDesignId): LockDesignMeta =>
  LOCK_DESIGN_META.find((item) => item.id === id) ?? INFINITY;

export const lockDesignPatch = (id: LockDesignId): LockDesignPatch => ({
  ...lockDesignById(id).patch,
});

/** Whether the user changed one of the selected preset's keys by hand. */
export const lockDesignModified = (
  settings: Settings,
  id: LockDesignId,
): boolean => {
  const patch = lockDesignById(id).patch as Record<string, unknown>;
  const values = settings as unknown as Record<string, unknown>;
  return Object.entries(patch).some(([key, value]) => values[key] !== value);
};
