/**
 * Rotating shell-settings backups.
 *
 * The settings JSON includes designs, wallpapers, shortcuts, custom CSS/HTML,
 * widgets and extensions. Backups live beside the shell's session.env so a
 * broken customization can be restored from Customization → Backups.
 */
import type { SettingsStore } from "./core";

export type BackupEntry = {
  name: string;
  path: string;
  bytes: number;
  modified: number;
};

type Options = {
  settings: SettingsStore;
  run: (argv: string[]) => Promise<string>;
  write: (path: string, data: string) => Promise<unknown>;
  notify?: (message: string) => void;
  lang?: "ru" | "en";
};

const DIR = "~/.config/infinityos/domicile/backups";
const PREFIX = "shell-";

export class ShellBackups {
  private readonly options: Options;
  private readonly text: (key: string) => string;
  private timer: number | undefined;
  private startTimer: number | undefined;
  private unsubscribe: (() => void) | null = null;
  private started = false;
  private lastPayload = "";
  private disposed = false;

  constructor(options: Options) {
    this.options = options;
    const ru = (options.lang ?? "ru") === "ru";
    this.text = (key) =>
      ru
        ? (
            {
              created: "Резервная копия создана",
              restored: "Настройки оболочки восстановлены",
              failed: "Не удалось создать резервную копию",
              bad: "Файл резервной копии повреждён",
              beforeRestore: "Перед восстановлением",
              auto: "Автосохранение",
            } as Record<string, string>
          )[key] ?? key
        : (
            {
              created: "Backup created",
              restored: "Shell settings restored",
              failed: "Could not create the backup",
              bad: "The backup file is damaged",
              beforeRestore: "Before restore",
              auto: "Auto backup",
            } as Record<string, string>
          )[key] ?? key;
  }

  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    this.unsubscribe = this.options.settings.subscribe(() => this.schedule());
    this.startTimer = window.setTimeout(() => {
      this.startTimer = undefined;
      if (this.disposed) return;
      if (this.options.settings.get().autoBackup) void this.create("auto");
    }, 2500);
  }

  stop(): void {
    this.disposed = true;
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = undefined;
    if (this.startTimer !== undefined) window.clearTimeout(this.startTimer);
    this.startTimer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  async create(reason = "manual"): Promise<boolean> {
    if (this.disposed) return false;
    const payload = JSON.stringify({
      format: "infinityos-domicile-backup",
      version: 1,
      createdAt: new Date().toISOString(),
      reason,
      settings: JSON.parse(this.options.settings.exportJson()),
    });
    if (reason === "auto" && payload === this.lastPayload) return false;
    this.lastPayload = payload;
    const dir = await this.resolveDir();
    if (this.disposed || dir === "") return false;
    await this.run(["sh", "-c", `mkdir -p ${q(dir)}`]);
    if (this.disposed) return false;
    const name = `${PREFIX}${new Date()
      .toISOString()
      .replace(/[:.]/g, "-")}.json`;
    const path = `${dir}/${name}`;
    try {
      await this.options.write(path, payload);
      await this.prune();
      if (reason === "manual") this.options.notify?.(this.text("created"));
      return true;
    } catch {
      this.options.notify?.(this.text("failed"));
      return false;
    }
  }

  async list(): Promise<BackupEntry[]> {
    const dir = await this.resolveDir();
    if (dir === "") return [];
    const marker = "__BACKUPS_OK__";
    const raw = await this.run([
      "sh",
      "-c",
      `d=${q(dir)}; find "$d" -maxdepth 1 -type f -name 'shell-*.json' -printf '%f\\000%s\\000%T@\\000' 2>/dev/null && printf '${marker}\\000'`,
    ]);
    const at = raw.lastIndexOf(marker);
    if (at < 0) return [];
    const parts = raw.slice(0, at).split("\0");
    const entries: BackupEntry[] = [];
    for (let index = 0; index + 2 < parts.length; index += 3) {
      const name = parts[index] ?? "";
      const bytes = Number.parseInt(parts[index + 1] ?? "0", 10);
      const modified = Number.parseFloat(parts[index + 2] ?? "0");
      if (name === "") continue;
      entries.push({
        name,
        path: `${dir}/${name}`,
        bytes: Number.isFinite(bytes) ? bytes : 0,
        modified: Number.isFinite(modified) ? modified * 1000 : 0,
      });
    }
    return entries.sort((first, second) => second.modified - first.modified);
  }

  async restore(name: string): Promise<boolean> {
    const dir = await this.resolveDir();
    if (dir === "" || !/^shell-[A-Za-z0-9._-]+\.json$/.test(name)) return false;
    const path = `${dir}/${name}`;
    const raw = await this.run(["sh", "-c", `cat ${q(path)} 2>/dev/null`]);
    if (raw.trim() === "") {
      this.options.notify?.(this.text("bad"));
      return false;
    }
    try {
      const parsed = JSON.parse(raw) as {
        format?: string;
        settings?: unknown;
      };
      const settings =
        parsed !== null && typeof parsed === "object" && parsed.settings !== undefined
          ? parsed.settings
          : parsed;
      await this.create("before-restore");
      if (!this.options.settings.importJson(JSON.stringify(settings))) {
        this.options.notify?.(this.text("bad"));
        return false;
      }
      this.options.notify?.(this.text("restored"));
      return true;
    } catch {
      this.options.notify?.(this.text("bad"));
      return false;
    }
  }

  async remove(name: string): Promise<boolean> {
    if (!/^shell-[A-Za-z0-9._-]+\.json$/.test(name)) return false;
    const dir = await this.resolveDir();
    if (dir === "") return false;
    await this.run(["sh", "-c", `rm -f ${q(`${dir}/${name}`)}`]);
    return true;
  }

  private schedule(): void {
    if (this.disposed || !this.options.settings.get().autoBackup) return;
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      void this.create("auto");
    }, 4500);
  }

  private async resolveDir(): Promise<string> {
    let home = "";
    try {
      home = (await this.run(["sh", "-c", 'printf %s "$HOME"'])).trim();
    } catch {
      home = "";
    }
    if (home === "") return "";
    return `${home}/.config/infinityos/domicile/backups`;
  }

  private async run(argv: string[]): Promise<string> {
    try {
      return await this.options.run(argv);
    } catch {
      return "";
    }
  }

  private async prune(): Promise<void> {
    const keep = Math.max(1, Math.min(30, this.options.settings.get().backupKeep));
    const entries = await this.list();
    for (const entry of entries.slice(keep)) {
      await this.run([
        "sh",
        "-c",
        `rm -f ${q(`${entry.path}`)}`,
      ]);
    }
  }
}

const q = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;
