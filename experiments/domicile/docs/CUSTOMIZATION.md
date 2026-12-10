# Центр кастомизации

Все настройки оболочки — плоский JSON-объект. Центр кастомизации
записывает его в `localStorage` (`infinityos.domicile.settings.v2`), а
`shell_options` в `domicile.json` может переопределить любой ключ.

## Как открыть

- Центр управления → «Настройки оболочки»;
- или из панели/дока, если кнопка настроек включена;
- `Super+Escape` закрывает.

Внутри: поиск по настройкам, разделы, сброс раздела, экспорт/импорт JSON.

## Внешний вид

| Ключ | Значения | Что делает |
|---|---|---|
| `language` | `ru`, `en` | Язык интерфейса |
| `themeMode` | `auto`, `light`, `dark` | Тема; `auto` следует системной |
| `accent` | `#rrggbb` | Акцентный цвет |
| `wallpaper` | `aurora`, `midnight`, `graphite`, `ocean` | Пресет обоев |
| `wallpaperDim` | 0–80 | Затемнение обоев, % |
| `wallpaperAnimated` | boolean | Движение орбов |
| `animations` | boolean | Анимации интерфейса |
| `reducedMotion` | boolean | Уменьшить движение |
| `inputFocusRing` | boolean | Синяя рамка у полей ввода; по умолчанию выключена |

## Панель

| Ключ | Значения | Что делает |
|---|---|---|
| `panelPosition` | `top`, `bottom`, `left`, `right` | Положение |
| `panelHeight` | 36–96 | Высота, px |
| `panelSideWidth` | 48–320 | Ширина боковой панели, px |
| `panelOpacity` | 0–1 | Прозрачность фона; `0` полностью скрывает поверхность |
| `panelBlur` | 0–80 | Размытие, px |
| `panelRadius` | 0–40 | Скругление, px |
| `panelLiquidGlass` | boolean | Жидкое стекло: блики и преломление |
| `panelSaturation` | 1–2 | Насыщенность стекла |
| `panelBorder` | boolean | Рамка панели |
| `panelShadow` | boolean | Тень |
| `panelShadowStrength` | 0–100 | Сила тени, % |
| `panelShowBrand` | boolean | Логотип и меню |
| `panelShowWorkspaces` | boolean | Переключатель рабочих столов |
| `panelShowActiveTitle` | boolean | Заголовок активного окна |
| `panelShowMacMenus` | boolean | Меню приложения macOS (Файл, Правка, …) |
| `panelShowClock` | boolean | Часы |
| `panelShowTray` | boolean | Системный лоток |
| `panelShowNetwork` | boolean | Сеть |
| `panelShowVolume` | boolean | Громкость |
| `panelShowBattery` | boolean | Батарея |
| `panelShowNotifications` | boolean | Уведомления |
| `panelShowOverview` | boolean | Обзор окон |
| `panelShowControl` | boolean | Центр управления |
| `panelShowPower` | boolean | Питание |
| `panelClockCentered` | boolean | Часы по центру |

## Док

| Ключ | Значения | Что делает |
|---|---|---|
| `dock` | `bottom`, `left`, `off` | Положение |
| `dockSize` | 36–96 | Размер иконок, px |
| `dockOpacity` | 0.1–1 | Прозрачность |
| `dockRadius` | 0–40 | Скругление |
| `dockAutoHide` | boolean | Автоскрытие |
| `dockMagnify` | boolean | Увеличение при наведении |
| `dockShowRunning` | boolean | Окна, которых нет в закреплённых |
| `dockShowLauncher` | boolean | Кнопка всех приложений |
| `dockSeparator` | boolean | Разделители |
| `pinned` | string[] | Закреплённые desktop-ID |

## Окна

| Ключ | Значения | Что делает |
|---|---|---|
| `gaps` | 0–64 | Отступ между окнами и краями |
| `windowRadius` | 0–32 | Скругление окон |
| `windowOpacity` | 0.5–1 | Прозрачность фона окна |
| `windowBlur` | 0–50 | Размытие titlebar/фона |
| `windowBorderWidth` | 0–4 | Толщина рамки |
| `windowShadow` | boolean | Тень |
| `titlebarHeight` | 28–56 | Высота заголовка |
| `titlebarStyle` | `glass`, `solid`, `minimal` | Стиль заголовка |
| `windowButtons` | `all`, `close`, `none` | Кнопки |
| `windowButtonSide` | `left`, `right` | Сторона кнопок |
| `macosWindowButtonSide` | `left`, `right` | Сторона кнопок в macOS-теме |
| `macosStandardWindowButtons` | boolean | Стандартный вид кнопок вместо traffic lights |
| `windowEffect` | `scale`, `fade`, `slide`, `none` | Появление окна |
| `snapEnabled` | boolean | Прилипание к краям |
| `snapThreshold` | 4–48 | Порог прилипания, px |
| `focusFollowsMouse` | boolean | Фокус за мышью |
| `doubleClickMaximize` | boolean | Двойной клик разворачивает |
| `activeBorder` | 0–4 | Рамка активного окна |

## Рабочие столы и обзор

| Ключ | Значения | Что делает |
|---|---|---|
| `workspaces` | 1–9 | Количество |
| `overviewStyle` | `grid`, `stack` | Вид обзора |
| `overviewColumns` | 1–5 | Колонок в сетке |

## Лаунчер

| Ключ | Значения | Что делает |
|---|---|---|
| `launcherStyle` | `full`, `compact` | Полноэкранный или панель |
| `launcherWidth` | 560–1400 | Ширина, px |
| `launcherColumns` | 2–8 | Колонок |
| `launcherIconSize` | 32–72 | Иконки, px |
| `launcherOpacity` | 0.3–1 | Прозрачность |
| `launcherBlur` | 0–60 | Размытие |
| `launcherShowComments` | boolean | Описания |
| `launcherShowPinned` | boolean | Раздел закреплённых |
| `launcherShowRecent` | boolean | Недавние (задел) |

## Уведомления

| Ключ | Значения | Что делает |
|---|---|---|
| `notificationEnabled` | boolean | Всплывающие тосты |
| `notificationTimeout` | 2–30 | Секунды |
| `notificationPosition` | `top-right`, `top-left`, `bottom-right`, `bottom-left` | Позиция |
| `notificationMax` | 1–8 | Максимум на экране |
| `notificationShowBody` | boolean | Текст |
| `notificationDoNotDisturb` | boolean | Не беспокоить |

## Индикаторы (OSD)

| Ключ | Значения | Что делает |
|---|---|---|
| `osdEnabled` | boolean | Показывать |
| `osdPosition` | `center`, `bottom`, `top` | Позиция |
| `osdTimeout` | 600–6000 | Миллисекунды |
| `osdStyle` | `bar`, `ring` | Стиль (ring — задел) |

## Часы

| Ключ | Значения | Что делает |
|---|---|---|
| `clockSeconds` | boolean | Секунды в панели |
| `clockFormat` | `24h`, `12h` | Формат |
| `weekStart` | `monday`, `sunday` | Начало недели |

## Блокировка

| Ключ | Значения | Что делает |
|---|---|---|
| `lockBlur` | 0–60 | Размытие фона |
| `lockShowClock` | boolean | Часы |
| `lockShowUser` | boolean | Имя пользователя |
| `lockClockSeconds` | boolean | Секунды |

## Приложения

- `pinned` — список desktop-ID без `.desktop`;
- в центре кастомизации можно удалить закреплённое и добавить новое;
- в лаунчере правый клик по приложению закрепляет/открепляет;
- в Minimal-сборках InfinityHub, Infinity Reader (`infinity`) и Infinity Play
  (`infinity-iplay2`) по умолчанию стартуют fullscreen. Это правило можно
  снять в «Правила приложения» → «Полный экран»; сохранённое `fullscreen:
  false` имеет приоритет над дефолтом.

## Дополнительно

- «Экспорт» копирует JSON в буфер обмена;
- «Импорт» принимает JSON и нормализует его: неизвестные ключи
  отбрасываются, числа ограничиваются диапазонами;
- «Сбросить всё» возвращает значения по умолчанию;
- «Сбросить раздел» — только ключи текущего раздела;
- `iplay2Enabled` (по умолчанию `true` в Minimal-сборках) добавляет в
  лаунчер приложение **Infinity Play** (`/apps/iplay2.html`) и направляет
  двойной клик по `.exe/.msi/.lnk/.bat/.cmd/.com/.reg` в него. Классический
  IPlay остаётся в меню как fallback. Переменная `INFINITY_IPLAY2=1`
  принудительно включает функцию, `INFINITY_IPLAY2=0/false` — выключает;
  без переменной используется сохранённая настройка. Если страница
  недоступна, оболочка запускает файл старым способом или открывает
  классический IPlay.
  Контракт запуска: `?path=<абсолютный путь к .exe>&lang=ru|en`
  (параметр `game` зарезервирован для идентификатора из библиотеки).

## Пример `domicile.json`

```json
{
  "shell": "/usr/share/infinityos/domicile/shell.js",
  "shell_options": {
    "language": "ru",
    "themeMode": "dark",
    "accent": "#7aa2ff",
    "wallpaper": "midnight",
    "panelPosition": "top",
    "panelHeight": 46,
    "dock": "bottom",
    "dockAutoHide": true,
    "gaps": 10,
    "windowEffect": "scale",
    "workspaces": 6,
    "launcherColumns": 5,
    "notificationPosition": "top-right",
    "clockFormat": "24h"
  }
}
```
