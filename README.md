# InfinityOS Domicile Shell

Экспериментальная оболочка InfinityOS для композитора
[Domicile](https://github.com/cprussin/domicile). Ветка
**`experiment/domicile`**, worktree
`C:\Users\infinity\Desktop\infinityos-wt\domicile`.

> Это не замена основной ветки и не включено в сборку по умолчанию.
> `main` и `next/build75` не изменяются. Всё, что здесь есть, живёт в
> `experiments/domicile/` и подключается к ISO только отдельным профилем.

## Что это

Domicile делает Chromium композитором: каждое окно приложения — элемент
`<app>` на одной веб-странице, а оболочка — обычный React/TypeScript-модуль.
Поэтому Infinity Shell переписан не как Python/GTK-процесс, а как одна
страница:

- окна приложений — DOM-элементы с CSS-анимациями, скруглениями и
  прозрачностью;
- панель, док, лаунчер, уведомления, OSD, lock screen и центр
  кастомизации — обычные элементы этой же страницы;
- веб-сайты — `<webview>`, нативные приложения — `<app>`;
- горячие клавиши, фокус, рабочие столы и границы окон — через SDK
  Domicile, без `hyprctl`, `shojiwm` и layer-shell.

## Быстрый запуск (Linux, Wayland)

```sh
# из этой папки
npm install
npm run build

# на существующем Wayland-десктопе откроется окно
domicile ./dist/shell.js

# или без локальной сборки — Domicile соберёт TS сам
domicile ./src/index.ts
```

Для проверки типов и сборки на любой ОС:

```sh
npm run typecheck
npm run build
```

На Windows проверяются только типы и сборка; сам композитор и `<app>`
работают только на Linux/Wayland.

## Что уже работает

| Область | Статус |
|---|---|
| Панель на каждом мониторе, положение сверху/снизу | ✅ |
| Док: закреплённые, запущенные, автоскрытие, увеличение | ✅ |
| Лаунчер: поиск, закреплённые, URL, запуск `.desktop` | ✅ |
| Окна: перетаскивание, resize, maximize, snap, тени | ✅ |
| Рабочие столы 1–9, перенос окна, overview-сетка | ✅ |
| Уведомления: тосты, центр, действия, DND | ✅ |
| OSD громкости/яркости/рабочего стола | ✅ |
| Lock screen + `session.unlock` + refusals | ✅ |
| Системный лоток (StatusNotifierItem) | ✅ базово |
| Портал-диалоги: Access/Account/USB/Wallpaper/Launcher | ✅ |
| FileChooser / ScreenCast / Print / AppChooser | ⚠️ приложение получает отмену, без зависания |
| Трей-меню `com.canonical.dbusmenu` | ⚠️ только primary/context click |
| Браузерные окна | ✅ показ и закрытие, без адресной строки |
| Multi-monitor размещение окон | ⚠️ панели на всех экранах, новые окна — на основном |
| Центр кастомизации | ✅ ~80 настроек, экспорт/импорт JSON |

## Горячие клавиши

| Клавиши | Действие |
|---|---|
| `Super+Space` / `Super+A` | Лаунчер |
| `Super+Tab` | Обзор окон |
| `Super+1…9` | Рабочий стол |
| `Super+Shift+1…9` | Перенести окно на рабочий стол |
| `Super+Left/Right/Up/Down` | Следующее/предыдущее окно |
| `Super+Q` | Закрыть окно |
| `Super+F` | Развернуть/восстановить |
| `Super+M` | Свернуть |
| `Super+L` | Заблокировать |
| `Super+T` | Сменить тему |
| `Super+N` | Уведомления |
| `Super+Escape` | Закрыть лаунчер/поповер/обзор |

`Super` — это `Meta` в терминах Domicile.

## Центр кастомизации

Открывается из центра управления (кнопка «Настройки») или из панели.
Разделы: внешний вид, панель, док, окна, рабочие столы, лаунчер,
уведомления, индикаторы, часы, блокировка, приложения, дополнительно,
о системе. Все значения сразу применяются и сохраняются в
`localStorage`; экспорт/импорт JSON — во вкладке «Дополнительно».

Полный список ключей и их влияние: [docs/CUSTOMIZATION.md](docs/CUSTOMIZATION.md).

Настройки можно закрепить в `domicile.json`:

```json
{
  "shell": "/usr/share/infinityos/domicile/shell.js",
  "shell_options": {
    "themeMode": "dark",
    "accent": "#7aa2ff",
    "panelPosition": "top",
    "dock": "bottom",
    "gaps": 10,
    "launcherColumns": 5
  }
}
```

`shell_options` переопределяют локальные значения при каждом старте.

## Структура

```
experiments/domicile/
  src/
    index.ts          экспорт Shell и options, обработка fatal-ошибок
    shell.ts          панель, док, поповеры, уведомления, lock, порталы
    wm.ts             окна, рабочие столы, snap, overview
    customization.ts  центр кастомизации и схема настроек
    apps.ts           .desktop-приложения и иконки через system-apps
    core.ts           типы Domicile, настройки, утилиты
    dom.ts            мини-DOM и иконки (без React)
    i18n.ts           RU/EN
    style.css         вся визуальная часть
  build.mjs           локальная сборка в один dist/shell.js
  packaging/          session-файл, конфиг, установка и ISO-оверлей
  docs/               миграция, кастомизация, риски
```

## Откат

Эксперимент полностью изолирован:

```sh
git switch next/build75          # основная работа
git branch -D experiment/domicile
git worktree remove ../infinityos-wt/domicile
```

Никакие системные файлы, пакеты или настройки основной ветки не
меняются, пока вы не запустите `packaging/install.sh` на Linux и не
включите Domicile-профиль ISO.

## Известные ограничения

- Domicile и его пакеты — alpha; API может измениться между коммитами.
- Нет Xwayland «из коробки»: X11-приложения запускаются через
  `xwayland-satellite` (пакет Domicile).
- Портал-выбор файлов и ScreenCast пока не реализованы; приложение
  получает отмену, а не зависает.
- `lock` требует настроенный PAM-сервис Domicile. Без него экран
  блокировки скажет, что проверка недоступна.
- Иконки приложений и трея зависят от установленных тем иконок.
- Полноценная интеграция со старыми встроенными приложениями
  InfinityOS (Books, Docker, Media, AI) — следующий этап; сейчас это
  отдельные веб-приложения, которые можно открыть через `<webview>`.
