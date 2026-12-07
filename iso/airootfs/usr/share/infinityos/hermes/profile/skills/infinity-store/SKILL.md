---
name: infinity-store
description: "Use for the InfinityOS app store: search Arch/AUR, install or remove packages, Flatpak, updates and install jobs."
version: 1.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, store, pacman, aur, flatpak, packages]
    related_skills: [infinity-actions, infinity-api]
---
# Магазин приложений Infinity

## Инструменты
- `store_status` — установлено/доступно, число обновлений.
- `store_catalog` — каталог InfinityOS и Flatpak.
- `store_search {"query","source":"arch|aur"}` — поиск.
- `store_install {"name","source":"arch|aur"}` — установка в фоне.
- `store_remove {"name","source"}` — удаление.
- `store_update` — проверить обновления; с `{"file":"..."}` установить.
- `store_jobs {"id"?}` — очередь и журнал.
- `store_flatpak {"action":"list|install|remove|launch","id"}`.

## Рабочий цикл
1. `store_search` → покажи пользователю имя, версию, репозиторий.
2. `store_install` → получи `job.id`.
3. Периодически `store_jobs {"id":...}`; не утверждай «установлено», пока
   `status` не станет `done`.
4. Проверь `store_status` или `apps_list`.

## Правила
- Arch/AUR меняют систему: подтверждай установку и удаление.
- AUR собирается через `makepkg`/yay/paru и требует `base-devel` и `git`;
  предупреди о времени сборки.
- Flatpak ставится в пользовательский профиль; Flathub добавляется отдельно.
- Не запускай `pacman -Sy`/`-Syu` вручную: `store_update` и установка уже
  обновляют нужные базы.
- Удаление пакета может затронуть зависимости. Если `store_remove` вернул
  ошибку о зависимостях, покажи её и спроси пользователя.
- Живой ISO: установка пакетов не сохранится после перезагрузки, если
  система не установлена на диск.
