---
name: hermes-ui-plugins
description: "Legacy Infinity Search browser-plugin authoring. Domicile does not load these plugins; use infinity-ui-customization and infinity-extensions instead."
version: 2.0.0
license: MIT
metadata:
  hermes:
    tags: [infinity, domicile, ui, legacy, extensions]
    related_skills: [infinity-ui-customization, infinity-extensions]
---
# Hermes UI plugins (legacy)

The old Infinity Search frontend (`E:\compilinfinity\app\hermes_module`) and
its `plugins/*.js` loader are not part of Domicile. Domicile renders the shell
with its own engine, so those browser plugins cannot be installed.

For the current system use:

- `infinity-ui-customization` — theme, accent, dock, panel, menu, windows,
  `custom.css`, `custom.js`, `dock.html`, `menu.html`, `home.html`;
- `infinity-extensions` — packaged extensions in
  `~/.local/share/infinityos/extensions/<id>/` with `extension.json`;
- `ui_apply`, `ui_custom_get`, `ui_custom_set`, `shell_reload`,
  `extensions_create`, `extensions_set_enabled`.

Do not search for `E:\compilinfinity`, `/desktop` or `:8281`: those paths are
obsolete in this image.
