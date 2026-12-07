# InfinityOS shell MCP server

`infinity-shell-mcp.mjs` exposes the running desktop's live appearance to the
built-in agent (Hermes or any MCP client). It has no npm dependencies and uses
the standard MCP stdio transport.

## How it works

```
agent ──MCP──▶ infinity-shell-mcp.mjs ──domicile send-shell──▶ shell
                                                               │
                                          settings.set(...) ───┘
                                          applied in the next frame
```

The shell listens for `domicile.shell.commands` and applies `set`, `theme`,
`accent`, `wallpaper`, `tiling`, `open`, `notify`, `lock`, `overview` and
`launcher` commands immediately. The same commands work from a terminal:

```sh
domicile send-shell set '{"themeMode":"dark","accent":"#ff7ab6","gaps":14}'
domicile send-shell theme light
domicile send-shell wallpaper midnight
domicile send-shell tiling on
domicile send-shell open system
domicile send-shell notify "Design updated"
```

## Tools

| Tool | Arguments | Effect |
|---|---|---|
| `shell_set` | any partial Settings object | Live settings patch |
| `shell_theme` | `{theme:"dark"\|"light"}` | Theme |
| `shell_accent` | `{accent:"#rrggbb"}` | Accent |
| `shell_wallpaper` | `{wallpaper:"aurora"\|...}` | Wallpaper |
| `shell_tiling` | `{enabled:boolean}` | Tiling mode |
| `shell_open` | `{panel:"settings"\|"system"}` | Open a center |
| `shell_notify` | `{text:string}` | Desktop notice |

## Register

Copy the server next to the shell on the installed system
(`/usr/share/infinityos/domicile/`) and add it to the agent's MCP config:

```json
{
  "mcpServers": {
    "infinity-shell": {
      "command": "node",
      "args": ["/usr/share/infinityos/domicile/infinity-shell-mcp.mjs"]
    }
  }
}
```

`DOMICILE_BIN` overrides the `domicile` executable path. The server must run
inside the graphical session (or with the same `XDG_RUNTIME_DIR` and
`WAYLAND_DISPLAY`) so `domicile send-shell` reaches the desktop.

## Limits

- The shell is trusted code: a tool call can change every setting, including
  keybindings and per-application rules.
- Only the keys in `Settings` are accepted; unknown keys are dropped.
- There is no undo beyond exporting the JSON from the customization center
  before an agent changes it.
- The MCP server does not read pixels or window contents; it changes the
  shell's configuration, not application state.
