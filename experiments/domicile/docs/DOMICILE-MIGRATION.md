# Миграция InfinityOS на Domicile

Документ описывает, что именно заменяется, что переносится и почему это
можно делать только в отдельной экспериментальной ветке.

## 1. Что такое Domicile (кратко)

Domicile — это Wayland-композитор, у которого **рендерер — Chromium**:

- `domicile-compositor` (Rust/Smithay) принимает Wayland-клиентов;
- пропатченный Chromium рисует страницу оболочки;
- нативное окно — элемент `<app app-id="…">` в этой странице;
- сайт — элемент `<webview>`;
- оболочка — JS/TS-модуль, экспортирующий `Shell(root, domicile)`;
- CSS применяется к окнам как к обычным элементам: `transform`,
  `border-radius`, `opacity`, `filter`, `z-index`, анимации;
- ввод и фокус маршрутизирует страница через `domicile.windows`,
  `domicile.keyboard` и `domicile.session`;
- системные интеграции (порталы, трей, уведомления, звук, сеть, батарея)
  доступны через namespace'ы SDK.

Ключевое следствие: **оболочка и окна — один документ**. Нельзя просто
запустить текущий GTK/WebKit-процесс «поверх» Domicile и получить тот же
результат. Нужна новая оболочка, что и сделано в `src/`.

## 2. Что заменяется

| Слой старой системы | Новая система |
|---|---|
| ShojiWM (Smithay-композитор) | `domicile-compositor` |
| Hyprland fallback | не входит; X11 — через `xwayland-satellite` |
| Python `infinity-shell` (GTK3/WebKit, layer-shell) | `infinityos-domicile-shell` (TS, одна страница) |
| `gtk-layer-shell` поверхности | обычные DOM-элементы |
| WebKitGTK 4.1/6.0 | Chromium-движок Domicile |
| `hyprctl` / `.socket2.sock` / ShojiWM IPC | `domicile.windows` / `domicile.keyboard` / события SDK |
| Waybar | панель и док внутри оболочки |
| swaylock / hyprlock | lock screen внутри оболочки + `session.lock` |
| swayidle / hypridle | idle/lock конфиг Domicile |
| fuzzel / KRunner | лаунчер внутри оболочки |
| `hyprpaper` | CSS-обои |
| `hyprbars` / GTK-рамки | titlebar и рамки окон на CSS |
| HTTP API `:8787` для Chrome | SDK-вызовы; старый API можно поднять отдельно как веб-сервис |

## 3. Что переносится из старой оболочки

Перенесено концептуально (не построчно):

- структура «панель + док-острова + лаунчер + центр управления»;
- рабочие столы и overview;
- уведомления, OSD, блокировка, питание;
- настройки темы, акцента, обоев, дока, отступов;
- RU/EN;
- поиск приложений и запуск `.desktop`;
- системный лоток;
- горячие клавиши `Super+…`.

Не перенесено в MVP (следующие этапы):

- встроенные приложения InfinityOS (Books, Docker, Media, Files, AI,
  Notes, Store) — это отдельные веб-приложения на старом HTTP API;
- полноценный file chooser / ScreenCast / Print / AppChooser порталы;
- вложенные меню трея `com.canonical.dbusmenu`;
- multi-monitor раскладка окон (панели уже на всех экранах);
- MPRIS/медиа-виджет, календарные события, погода, буфер обмена;
- автомонтирование, MTP, обновления, магазин;
- старые расширения Chrome и Python-расширения.

Их можно вернуть двумя путями:

1. **Webview-интеграция.** Поднять старый Python API как user-сервис и
   открывать `http://127.0.0.1:8787/...` в `<webview>`. Это самый быстрый
   способ сохранить Books/Docker/Media/AI.
2. **Нативный перенос.** Переписать нужные экраны на TypeScript и SDK
   Domicile. Дороже, но убирает Python/GTK-стек полностью.

## 4. Что удаляется из Domicile-профиля ISO

Чтобы не тащить неиспользуемое:

- пакеты `shojiwm`, `waybar`, `swaylock`, `swayidle`, `hyprpaper`,
  `hypridle`, `hyprlock`, `hyprbars`, `fuzzel`, если они не нужны другим
  приложениям;
- `gtk3`, `gtk-layer-shell`, `webkit2gtk-4.1`, `gtk4`, `gtk4-layer-shell`,
  `webkitgtk-6.0` — только если от них не зависят оставшиеся приложения
  (проверить `pacman -Qi` перед удалением);
- `/usr/local/bin/infinity-shell`, `/usr/lib/infinityos/shell`,
  `/usr/share/infinityos/shell` — старую оболочку;
- systemd-юниты `infinity-shell.service`, `infinityos-shojiwm.target`,
  `infinityos-autostart.service` — заменить на Domicile-сессию;
- Waybar-конфиги и `~/.config/shojiwm`, `~/.config/hypr` из skel;
- старый session-файл `infinityos-shojiwm.desktop`.

Скрипт-заготовка: `packaging/strip-legacy.sh` (dry-run по умолчанию).

Важно: **не удалять это из основной ветки**. Только Domicile-профиль
собирает образ без legacy-слоя.

## 5. Этапы миграции

### Этап 0 — изоляция (сделано)

- ветка `experiment/domicile` от `next/build75`;
- отдельный worktree;
- никаких изменений в `iso/`, `build/` основной ветки;
- сборка оболочки в `experiments/domicile/`.

### Этап 1 — оболочка (сделано в MVP)

- панель, док, лаунчер, окна, рабочие столы, overview;
- уведомления, OSD, lock screen, питание, трей;
- центр кастомизации и настройки;
- портал-диалоги с безопасной отменой неподдержанного.

### Этап 2 — установка и сессия (заготовки)

- `packaging/install.sh` — установка оболочки и session-файла;
- `packaging/iso/` — оверлей профиля, репозиторий Domicile, конфиг;
- `packaging/strip-legacy.sh` — удаление старого слоя.

### Этап 3 — приложения

- решить судьбу Books/Docker/Media/Files/AI:
  webview к старому API или перенос;
- MPRIS, буфер обмена, календарь, погода;
- портал FileChooser (свой file picker на `domicile.files`).

### Этап 4 — железо

- GPU: Intel/AMD/NVIDIA, VM (llvmpipe), HiDPI;
- несколько мониторов и горячее подключение;
- idle/lock/PAM, suspend, питание;
- Xwayland-satellite для X11-приложений.

### Этап 5 — сборка ISO

- отдельный `packages-domicile.x86_64`;
- отдельный `profiledef`;
- smoke-тест QEMU: старт сессии, окно, лаунчер, lock, выключение;
- только после этого — решение о переносе в основную ветку.

## 6. Риски и честная оценка

**Сильные стороны:**

- окна и веб-контент в одном дереве — уникальные эффекты и единый UI;
- CSS-анимации окон без композиторских плагинов;
- одна страница на все мониторы;
- оболочка полностью на TS, без Python/GTK;
- настройки и темы можно менять без перезапуска.

**Риски:**

- Domicile молодой: alpha-пакеты, меняющийся SDK, пропатченный Chromium;
- отладка сложнее: ошибка страницы может уронить всю оболочку;
- производительность на слабых GPU/VM не проверена;
- нет Xwayland по умолчанию;
- порталы и трей ещё не полные;
- зависимость от одного upstream-проекта;
- безопасность: оболочка имеет доступ к файлам/процессам/D-Bus, это
  доверенный код.

**Вывод:** эксперимент оправдан, если он остаётся opt-in веткой и
отдельным ISO-профилем. Перенос в `main` — только после этапов 3–5 и
проверки на реальном ноутбуке.
