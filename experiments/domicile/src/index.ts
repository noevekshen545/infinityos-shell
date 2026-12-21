/// <reference types="vite/client" />

import "./style.css";

import { defineOptions, option } from "@domicile-desktop/sdk/options";
import type { Shell as ShellModule } from "@domicile-desktop/sdk/shell";
import type { DomicileLike } from "./core";
import { h } from "./dom";
import { applyInspectorStyles } from "./inspector";
import { installListenerRegistry } from "./listener-registry";
import { Desktop } from "./react/Desktop";
import { mount } from "./react/sdk-react";
import { installShellSupervisor, requestShellRecovery } from "./shell-supervisor";

installShellSupervisor();

/**
 * The options the Settings app exposes under `shell_options`. The shell's
 * own customization center covers every key in `Settings`; these are the
 * stable, documented subset a packaged ISO can pin.
 */
export const options = defineOptions({
  appearance: {
    language: option.choice("Interface language", ["ru", "en"], "ru"),
    theme: option.choice("Theme", ["auto", "light", "dark"], "auto"),
    accent: option.text("Accent color", "#7aa2ff"),
    wallpaper: option.choice("Wallpaper", ["start", "aurora", "midnight", "graphite", "ocean"], "start"),
  },
  panel: {
    position: option.choice("Panel position", ["top", "bottom"], "top"),
    height: option.number("Panel height", 46, { min: 36, max: 96 }),
    opacity: option.number("Panel opacity, percent", 72, { min: 0, max: 100 }),
  },
  dock: {
    position: option.choice("Dock position", ["bottom", "left", "off"], "bottom"),
    size: option.number("Dock icon size", 56, { min: 36, max: 96 }),
    autoHide: option.toggle("Auto-hide the dock", false),
  },
  windows: {
    gaps: option.number("Gap between windows", 10, { min: 0, max: 64 }),
    radius: option.number("Window corner radius", 16, { min: 0, max: 32 }),
    opacity: option.number("Window opacity, percent", 96, { min: 50, max: 100 }),
    effect: option.choice("Window opening effect", ["scale", "fade", "slide", "none"], "scale"),
  },
  workspaces: {
    count: option.number("Workspaces", 6, { min: 1, max: 9 }),
    overviewColumns: option.number("Overview columns", 3, { min: 1, max: 5 }),
  },
  launcher: {
    style: option.choice("Launcher style", ["full", "compact"], "full"),
    columns: option.number("Application columns", 4, { min: 2, max: 8 }),
    showComments: option.toggle("Show application descriptions", true),
  },
  notifications: {
    enabled: option.toggle("Show notification popups", true),
    timeout: option.number("Notification time, seconds", 6, { min: 2, max: 30 }),
    doNotDisturb: option.toggle("Do not disturb", false),
  },
  clock: {
    seconds: option.toggle("Show seconds", false),
    format: option.choice("Time format", ["24h", "12h"], "24h"),
  },
});

const reactShell = mount(Desktop);

const boot = (root: HTMLElement, domicile: DomicileLike): void => {
  try {
    // Install diagnostics and persisted inspector rules before the shell
    // creates its DOM, so saved overrides are present from the first paint.
    // Diagnostics must never prevent the desktop from booting.
    try {
      installListenerRegistry();
      applyInspectorStyles();
    } catch (error) {
      console.warn("infinity-domicile: inspector bootstrap skipped", error);
    }
    // React owns the shell mount; Desktop creates InfinityShell in an effect.
    reactShell(root, domicile);
  } catch (error) {
    console.error("infinity-domicile: the shell failed to start", error);
    if (requestShellRecovery("startup")) return;
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    root.append(
      h(
        "div",
        { class: "fatal" },
        h("h1", { text: "InfinityOS Shell" }),
        h("p", { text: "The shell failed to start. The desktop is still running; reload the shell after fixing the error." }),
        h("pre", { text: message }),
        h(
          "button",
          {
            class: "primary-button",
            text: "Reload shell",
            on: {
              click: () => {
                globalThis.location?.reload();
              },
            },
          },
        ),
      ),
    );
  }
};

export const Shell: ShellModule = (root, domicile) => {
  boot(root, domicile as unknown as DomicileLike);
};
