# User repositories (widgets, extensions, apps)

The Domicile shell can read user-hosted JSON catalogs. The same manifest and
the same repository browser are used in three places:

- **Кастомизация → Виджеты → Репозитории виджетов**
- **Кастомизация → Расширения → Репозитории расширений**
- **Store → Репозитории → Репозитории приложений**

Every panel has a `?` button with a ready-to-copy example and validation notes.
The manifest is fetched through the shell with `curl`, so it works on GitHub
Raw, GitLab, a static host or a local HTTP server without browser CORS issues.

## Manifest

One URL points to one JSON file. Host the file itself; links to GitHub HTML
pages do not work.

```json
{
  "schema": "infinityos.repo.v1",
  "id": "my-collection",
  "name": "My collection",
  "version": "1.0.0",
  "author": "your-name",
  "description": "Optional description",
  "homepage": "https://example.com",
  "widgets": [],
  "extensions": [],
  "apps": []
}
```

At least one of `widgets`, `extensions` or `apps` must contain a valid item.
The cache lives for five minutes; **Обновить** bypasses it.

### Widgets

```json
{
  "id": "focus-clock",
  "name": "Focus clock",
  "description": "Large clock with seconds",
  "type": "clock",
  "category": "time",
  "width": 260,
  "height": 150,
  "color": "#7aa2ff",
  "value": "seconds"
}
```

Supported `type` values are the normal widget types: `clock`, `date`,
`calendar`, `system`, `battery`, `network`, `volume`, `weather`, `notes`,
`todo`, `media`, `clipboard`, `launcher`, `sysinfo`, `countdown`, `stopwatch`,
`calculator`, `news`, `quote`, `disk`, `processes`, `worldclock`, `shortcuts`,
`rss`, `timer`, `custom`.

A custom widget uses declarative HTML/CSS:

```json
{
  "id": "glass-card",
  "name": "Glass card",
  "type": "custom",
  "width": 280,
  "height": 190,
  "code": {
    "html": "<div class=\"card\"><b>Hello</b></div>",
    "css": ".card{padding:14px;border-radius:14px;background:rgba(122,162,255,.14)}"
  }
}
```

Repository widget JavaScript is stored but **not executed automatically**. The
user can enable it in the widget editor, where it runs in an isolated iframe.
Python widget types are rejected from repositories, and Python code is stripped.

### Extensions

```json
{
  "id": "corner-clock",
  "name": "Corner clock",
  "version": "1.0.0",
  "icon": "◷",
  "description": "A small live clock",
  "css": ".corner-clock{position:fixed;right:18px;bottom:18px;padding:8px 12px}",
  "html": "<div class=\"corner-clock\" data-role=\"clock\">--:--</div>",
  "js": "const tick=()=>infinity.set('clock',new Date().toLocaleTimeString());tick();setInterval(tick,1000);",
  "permissions": []
}
```

Extension HTML is inserted into the desktop layer. The installer strips
scripts, iframes, objects, forms, `on*` handlers and `javascript:` URLs.
JavaScript runs in a sandboxed iframe and can use:

- `infinity.notify(text)` and `infinity.openSettings()`
- `infinity.openApp("files" | "store" | "settings" | <catalog id>)`
- `infinity.set(role, text)` and `infinity.toggleClass(role, className, on)`
  for elements with `data-role="..."` inside the extension HTML
- `infinity.storage.get/set/remove(key)`
- `infinity.http(url)` — requires the `http` permission
- `infinity.run(command)` — requires the `commands` permission
- `infinity.clipboard.write(text)` — requires the `clipboard` permission

Repository extensions are installed with Python disabled; `commands` is always
removed from the manifest permissions, and `http`/`clipboard` are shown in the
editor. The user can grant `commands` manually after a risk confirmation.

### Apps

```json
{
  "id": "firefox",
  "name": "Firefox",
  "description": "Browser from Arch extra",
  "version": "latest",
  "category": "network",
  "category_label": "Network",
  "accent": "#ff9f43",
  "install": { "type": "arch", "name": "firefox" }
}
```

Install methods:

| `install.type` | Fields | Operation |
| --- | --- | --- |
| `arch` | `name` | `pacman -S` through the Store backend |
| `aur` | `name` | AUR helper / makepkg through the Store backend |
| `flatpak` | `id` | `flatpak install` into the user profile |

The shorthand `"install": "arch:firefox"`, `"install": "aur:yay-bin"` and
`"install": "flatpak:org.gnome.Calculator"` is also accepted.

App entries are package references, not arbitrary scripts. Installation still
uses the normal Store job queue, logs and confirmation dialogs.

## Validation and safety

- Only `http` and `https` URLs are accepted.
- The manifest is capped at 4 MB, item ids at 80 characters, code fields at
  50 KB.
- `schema` must be missing or start with `infinityos.repo`.
- Duplicate repository URLs are rejected.
- Installed widgets and extensions remember `origin` (repository URL, item id,
  version). Pressing **Обновить** on an installed card replaces the existing
  item in place.
- Removing a repository never removes installed items automatically.
- Repository widgets/extensions are installed into the normal settings and can
  be removed from the regular widget/extension cards.
