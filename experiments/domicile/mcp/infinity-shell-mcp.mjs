#!/usr/bin/env node
/**
 * InfinityOS shell MCP server.
 *
 * Exposes the running Domicile shell's live settings as MCP tools. Each tool
 * calls `domicile send-shell`, which the shell listens to and applies at once.
 * The server is intentionally dependency-free: it speaks the MCP stdio
 * transport (newline-delimited JSON-RPC 2.0) with Node's standard library.
 *
 * Register it with the built-in agent, for example:
 *   {
 *     "mcpServers": {
 *       "infinity-shell": {
 *         "command": "node",
 *         "args": ["/usr/share/infinityos/domicile/infinity-shell-mcp.mjs"]
 *       }
 *     }
 *   }
 *
 * Requirements: `domicile` on PATH, an active Domicile session with this
 * shell. Errors are returned as tool results, never as protocol failures.
 */

import { spawnSync } from "node:child_process";

const SERVER = { name: "infinity-shell", version: "0.2.0" };
const PROTOCOL = "2024-11-05";
const DOMICILE = process.env.DOMICILE_BIN || "domicile";

const tools = [
  {
    name: "shell_set",
    description:
      "Change any InfinityOS shell setting live. Accepts the same keys as the customization center, for example {themeMode:'dark', accent:'#ff7ab6', gaps:14, tilingMode:true}.",
    inputSchema: {
      type: "object",
      additionalProperties: true,
      description: "Partial Settings object.",
    },
  },
  {
    name: "shell_theme",
    description: "Switch the desktop and shell theme.",
    inputSchema: {
      type: "object",
      properties: { theme: { type: "string", enum: ["dark", "light"] } },
      required: ["theme"],
    },
  },
  {
    name: "shell_accent",
    description: "Set the accent color as #rrggbb.",
    inputSchema: {
      type: "object",
      properties: { accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" } },
      required: ["accent"],
    },
  },
  {
    name: "shell_wallpaper",
    description: "Choose a wallpaper preset.",
    inputSchema: {
      type: "object",
      properties: {
        wallpaper: { type: "string", enum: ["aurora", "midnight", "graphite", "ocean"] },
      },
      required: ["wallpaper"],
    },
  },
  {
    name: "shell_tiling",
    description: "Turn the tiling layout on or off.",
    inputSchema: {
      type: "object",
      properties: { enabled: { type: "boolean" } },
      required: ["enabled"],
    },
  },
  {
    name: "shell_open",
    description: "Open the customization center or system settings.",
    inputSchema: {
      type: "object",
      properties: { panel: { type: "string", enum: ["settings", "system"] } },
      required: ["panel"],
    },
  },
  {
    name: "shell_notify",
    description: "Show a short notice on the desktop, useful for confirming an agent action.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", maxLength: 500 } },
      required: ["text"],
    },
  },
];

const send = (message) => {
  process.stdout.write(`${JSON.stringify(message)}\n`);
};

const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
const fail = (id, code, message) => send({ jsonrpc: "2.0", id, error: { code, message } });

const runShell = (args) => {
  const result = spawnSync(DOMICILE, ["send-shell", ...args], {
    encoding: "utf8",
    timeout: 8000,
  });
  if (result.error) return { ok: false, text: result.error.message };
  const text = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  return { ok: result.status === 0, text: text || `exit ${result.status}` };
};

const callTool = (name, args) => {
  switch (name) {
    case "shell_set": {
      const settings = args && typeof args === "object" ? args : {};
      return runShell(["set", JSON.stringify(settings)]);
    }
    case "shell_theme":
      return runShell(["theme", args?.theme === "light" ? "light" : "dark"]);
    case "shell_accent":
      if (!/^#[0-9a-f]{6}$/i.test(String(args?.accent ?? ""))) {
        return { ok: false, text: "accent must be #rrggbb" };
      }
      return runShell(["accent", String(args.accent)]);
    case "shell_wallpaper":
      return runShell(["wallpaper", String(args?.wallpaper ?? "")]);
    case "shell_tiling":
      return runShell(["tiling", args?.enabled === false ? "off" : "on"]);
    case "shell_open":
      return runShell(["open", args?.panel === "system" ? "system" : "settings"]);
    case "shell_notify":
      return runShell(["notify", String(args?.text ?? "").slice(0, 500)]);
    default:
      return { ok: false, text: `unknown tool: ${name}` };
  }
};

const handle = (message) => {
  if (message.method === "initialize") {
    reply(message.id, {
      protocolVersion: PROTOCOL,
      capabilities: { tools: {} },
      serverInfo: SERVER,
    });
    return;
  }
  if (message.method === "tools/list") {
    reply(message.id, { tools });
    return;
  }
  if (message.method === "tools/call") {
    const name = message.params?.name;
    const args = message.params?.arguments ?? {};
    const result = callTool(name, args);
    reply(message.id, {
      content: [{ type: "text", text: result.text }],
      isError: !result.ok,
    });
    return;
  }
  if (message.method === "ping") {
    reply(message.id, {});
    return;
  }
  if (message.id !== undefined) {
    fail(message.id, -32601, `method not found: ${message.method}`);
  }
};

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  for (;;) {
    const newline = buffer.indexOf("\n");
    if (newline === -1) break;
    const line = buffer.slice(0, newline).trim();
    buffer = buffer.slice(newline + 1);
    if (line === "") continue;
    try {
      handle(JSON.parse(line));
    } catch (error) {
      process.stderr.write(`infinity-shell-mcp: ${error?.message ?? error}\n`);
    }
  }
});

process.stdin.on("end", () => process.exit(0));
