import { h, icon, replace } from "./dom";
import { resultOr, type DomicileLike } from "./core";
import "./webapps-app.css";

type Lang = "ru" | "en";

type WebApp = {
  id: string;
  name: string;
  url: string;
  kind: "url" | "local";
  createdAt: number;
  /** Absolute path to a local icon, used verbatim in the .desktop file. */
  icon?: string;
};

type Options = {
  domicile: DomicileLike;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify?: (message: string) => void;
  refreshApps?: () => void;
  initial?: { url: string; title?: string };
};

const REGISTRY = ".local/share/infinityos/webapps.json";
const APPLICATIONS = ".local/share/applications";

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const safeName = (value: string): string => value.replace(/[\r\n]+/g, " ").trim().slice(0, 80);

const iconSrc = (value: string): string =>
  value.startsWith("data:") || /^https?:/i.test(value)
    ? value
    : `/api/icon?name=${encodeURIComponent(value)}`;

/**
 * Install a site or a local HTML page as a Domicile app window.
 *
 * The manager itself is a normal shell window; every installed app is opened
 * by the engine's browser.openApp, so it has no address bar and shares the
 * browser's profile/partition.
 */
export class WebAppsApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private apps: WebApp[] = [];
  private name = "";
  private url = "";
  private icon = "";
  private kind: "url" | "local" = "url";
  private status = "";
  private loaded = false;

  constructor(options: Options) {
    this.options = options;
    this.root = h("div", { class: "webapps-app" });
    if (options.initial !== undefined) {
      this.url = options.initial.url;
      this.name = options.initial.title ?? hostOf(options.initial.url);
      this.kind = options.initial.url.startsWith("file:") ? "local" : "url";
    }
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    void this.load();
  }

  /** Prefill the form when the browser asks to install another page. */
  offer(initial: { url: string; title?: string }): void {
    this.url = initial.url;
    this.name = initial.title ?? hostOf(initial.url);
    this.icon = "";
    this.kind = initial.url.startsWith("file:") ? "local" : "url";
    this.status = "";
    this.render();
  }

  async openById(id: string): Promise<void> {
    if (!this.loaded) await this.load();
    const app = this.apps.find((item) => item.id === id);
    if (app !== undefined) this.openApp(app);
  }

  private t(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private async load(): Promise<void> {
    this.loaded = true;
    try {
      const raw = resultOr<string>(
        await this.options.domicile.files.readText(REGISTRY),
        "",
      );
      const parsed = raw.trim() === "" ? [] : (JSON.parse(raw) as unknown);
      this.apps = (Array.isArray(parsed) ? parsed : [])
        .map((item) => {
          if (item === null || typeof item !== "object") return undefined;
          const row = item as Record<string, unknown>;
          const id = typeof row.id === "string" ? row.id : "";
          const name = typeof row.name === "string" ? row.name : "";
          const url = typeof row.url === "string" ? row.url : "";
          if (id === "" || name === "" || url === "") return undefined;
          return {
            id,
            name,
            url,
            kind: row.kind === "local" ? ("local" as const) : ("url" as const),
            createdAt: typeof row.createdAt === "number" ? row.createdAt : 0,
            ...(typeof row.icon === "string" && row.icon !== "" ? { icon: row.icon } : {}),
          };
        })
        .filter((item): item is WebApp => item !== undefined);
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.apps = [];
    }
    this.render();
  }

  private async ensureDir(path: string): Promise<void> {
    try {
      await this.options.domicile.files.createDir?.(path);
    } catch {
      // The directory exists, or this SDK has no createDir; the write below
      // reports the real error if it still cannot create the file.
    }
  }

  private async homeDir(): Promise<string> {
    const home = (await this.options.run(["sh", "-c", 'printf %s "$HOME"'])).trim();
    if (home === "") throw new Error(this.t("Не удалось определить HOME", "Cannot resolve HOME"));
    return home;
  }

  /**
   * Copy/download/upload the chosen image into the icon theme root.  /api/icon
   * only serves absolute paths under the icon roots, so ~/.local/share/icons
   * is the safe place for a web app icon.
   */
  private async stageIcon(id: string, raw: string): Promise<string> {
    const value = raw.trim();
    if (value === "") return "";
    const home = await this.homeDir();
    const dir = ".local/share/icons/infinityos-webapps";
    const mime = /^data:image\/([a-z0-9.+-]+)/i.exec(value)?.[1] ?? "";
    const urlExt = /\.(svg|png|jpe?g|webp)(?:[?#]|$)/i.exec(value)?.[1] ?? "";
    let ext = (mime !== "" ? mime : urlExt).toLowerCase();
    if (ext === "svg+xml") ext = "svg";
    if (ext === "jpeg") ext = "jpg";
    if (!["svg", "png", "jpg", "webp"].includes(ext)) ext = "png";
    const rel = `${dir}/${id}.${ext}`;
    const dest = `${home}/${rel}`;
    await this.ensureDir(dir);

    if (value.startsWith("data:")) {
      const match = /^data:([^;,]*)(;base64)?,([\s\S]*)$/.exec(value);
      if (match === null) throw new Error(this.t("Некорректная картинка", "Invalid image"));
      const body = match[3] ?? "";
      const bytes = match[2] === ";base64"
        ? Uint8Array.from(atob(body), (char) => char.charCodeAt(0))
        : new TextEncoder().encode(decodeURIComponent(body));
      await this.options.domicile.files.write(rel, bytes);
    } else if (value.startsWith("/")) {
      await this.options.run(["sh", "-c", 'cp -- "$1" "$2"', "sh", value, dest]);
    } else if (/^https?:\/\//i.test(value)) {
      await this.options.run(["curl", "-fsSL", "--max-time", "20", "-o", dest, value]);
    } else {
      throw new Error(this.t(
        "Иконка должна быть http(s)-URL, абсолютным путём или файлом",
        "Icon must be an http(s) URL, an absolute path or a file",
      ));
    }
    // runText() swallows command failures, so verify the staged file exists
    // and is non-empty before writing a broken Icon= into the .desktop file.
    const staged = (await this.options.run([
      "sh",
      "-c",
      'if [ -s "$1" ]; then printf 1; fi',
      "sh",
      dest,
    ])).trim();
    if (staged !== "1") {
      throw new Error(this.t(
        "Не удалось сохранить изображение иконки",
        "Could not save the icon image",
      ));
    }
    return dest;
  }

  private async save(): Promise<void> {
    await this.ensureDir(".local/share/infinityos");
    await this.options.domicile.files.write(
      REGISTRY,
      JSON.stringify(this.apps, null, 2),
    );
  }

  private desktopPath(id: string): string {
    return `${APPLICATIONS}/infinity-webapp-${id}.desktop`;
  }

  private async writeDesktop(app: WebApp): Promise<void> {
    await this.ensureDir(APPLICATIONS);
    const name = safeName(app.name);
    const comment = app.kind === "local" ? "Local web page" : "Web application";
    const quote = (value: string): string =>
      `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
    const desktop = [
      "[Desktop Entry]",
      "Type=Application",
      `Name=${name}`,
      `Comment=${comment}`,
      `Exec=domicile open --app --id webapp:${app.id} --reuse focus ${quote(app.url)}`,
      `Icon=${app.icon ?? "web-browser"}`,
      "NoDisplay=false",
      "Terminal=false",
      "Categories=Network;",
      "StartupNotify=true",
      "",
    ].join("\n");
    await this.options.domicile.files.write(this.desktopPath(app.id), desktop);
  }

  private async add(): Promise<void> {
    const name = safeName(this.name) || hostOf(this.url);
    const raw = this.url.trim();
    if (name === "" || raw === "") {
      this.status = this.t("Укажите имя и адрес/файл", "Enter a name and an address/file");
      this.render();
      return;
    }
    let url = raw;
    if (this.kind === "local") {
      let path = url;
      if (path.startsWith("file://")) {
        try {
          path = decodeURIComponent(new URL(path).pathname);
        } catch {
          this.status = this.t("Некорректный file:// адрес", "Invalid file:// address");
          this.render();
          return;
        }
      }
      if (!path.startsWith("/")) {
        this.status = this.t("Локальный путь должен начинаться с /", "A local path must start with /");
        this.render();
        return;
      }
      let probe = "file";
      try {
        probe = (await this.options.run([
          "sh",
          "-c",
          'if [ -d "$1" ]; then echo dir; elif [ -f "$1" ]; then echo file; else echo missing; fi',
          "sh",
          path,
        ])).trim();
      } catch {
        // The probe is best-effort; an unreadable file still opens in the browser.
      }
      if (probe === "missing") {
        this.status = this.t("Файл или папка не найдены", "File or folder not found");
        this.render();
        return;
      }
      const fileUrl = new URL("file:///");
      fileUrl.pathname = path;
      // A folder needs the trailing slash for the engine's directory listing.
      if (probe === "dir" && !fileUrl.pathname.endsWith("/")) fileUrl.pathname += "/";
      url = fileUrl.href;
    } else {
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(url)) url = `https://${url}`;
      if (!/^https?:\/\//i.test(url)) {
        this.status = this.t("Поддерживаются только http/https", "Only http/https are supported");
        this.render();
        return;
      }
      try {
        url = new URL(url).href;
      } catch {
        this.status = this.t("Некорректный адрес сайта", "Invalid website address");
        this.render();
        return;
      }
    }
    const id = `webapp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    let icon = "";
    try {
      icon = await this.stageIcon(id, this.icon);
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.render();
      return;
    }
    const app: WebApp = {
      id,
      name,
      url,
      kind: this.kind,
      createdAt: Date.now(),
      ...(icon === "" ? {} : { icon }),
    };
    this.apps = [app, ...this.apps];
    try {
      await this.save();
      await this.writeDesktop(app);
      this.name = "";
      this.url = "";
      this.icon = "";
      this.status = this.t("Приложение установлено", "App installed");
      this.options.refreshApps?.();
      this.options.notify?.(this.t("Приложение установлено", "App installed"));
      this.render();
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.render();
    }
  }

  private openApp(app: WebApp): void {
    try {
      if (this.options.domicile.browser.openApp !== undefined) {
        const id = `webapp:${app.id}`;
        const windows = this.options.domicile.browser.windows;
        // Only ask for focus when the app window is actually still open.
        // A stale "focus" can leave a closed app looking like it never opened.
        const reuse = windows === undefined
          ? 1
          : windows.some((item) => item.isApp === true && item.appId === id) ? 1 : 0;
        this.options.domicile.browser.openApp(app.url, { id, reuse });
      } else {
        this.options.domicile.browser.open(app.url);
      }
      this.options.notify?.(this.t(`Открываю ${app.name}`, `Opening ${app.name}`));
    } catch (error) {
      this.options.notify?.(error instanceof Error ? error.message : String(error));
    }
  }

  private async remove(app: WebApp): Promise<void> {
    this.apps = this.apps.filter((item) => item.id !== app.id);
    try {
      await this.save();
      await this.options.run([
        "sh",
        "-c",
        `rm -f "$HOME/${APPLICATIONS}/infinity-webapp-${app.id}.desktop"`,
      ]);
      if (app.icon !== undefined && app.icon.startsWith("/")) {
        await this.options.run(["sh", "-c", 'rm -f -- "$1"', "sh", app.icon]);
      }
      this.status = this.t("Приложение удалено", "App removed");
      this.options.refreshApps?.();
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
    }
    this.render();
  }

  private render(): void {
    const nameInput = h("input", {
      class: "webapps-input",
      attrs: {
        type: "text",
        value: this.name,
        placeholder: this.t("Название", "Name"),
        "aria-label": this.t("Название", "Name"),
      },
    }) as HTMLInputElement;
    nameInput.addEventListener("input", () => { this.name = nameInput.value; });
    const urlInput = h("input", {
      class: "webapps-input webapps-url",
      attrs: {
        type: "text",
        value: this.url,
        placeholder:
          this.kind === "local"
            ? this.t("/home/infinity/page.html или папка", "/home/infinity/page.html or a folder")
            : this.t("https://example.com", "https://example.com"),
        "aria-label": this.t("Адрес", "Address"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    urlInput.addEventListener("input", () => { this.url = urlInput.value; });
    const iconInput = h("input", {
      class: "webapps-input webapps-icon-url",
      attrs: {
        type: "text",
        value: this.icon.startsWith("data:") ? "" : this.icon,
        placeholder: this.t("URL иконки или путь (необязательно)", "Icon URL or path (optional)"),
        "aria-label": this.t("Иконка", "Icon"),
        spellcheck: "false",
      },
    }) as HTMLInputElement;
    iconInput.addEventListener("input", () => { this.icon = iconInput.value.trim(); });
    const iconFile = h("input", {
      attrs: {
        type: "file",
        accept: "image/png,image/svg+xml,image/jpeg,image/webp",
        hidden: "true",
      },
    }) as HTMLInputElement;
    iconFile.addEventListener("change", () => {
      const file = iconFile.files?.[0];
      if (file === undefined) return;
      const reader = new FileReader();
      reader.onload = () => {
        this.icon = typeof reader.result === "string" ? reader.result : "";
        this.render();
      };
      reader.readAsDataURL(file);
      iconFile.value = "";
    });
    const pickIcon = h("button", {
      class: "webapps-ghost",
      attrs: { type: "button", title: this.t("Выбрать изображение иконки", "Choose icon image") },
      text: this.t("Иконка…", "Icon…"),
      on: { click: () => iconFile.click() },
    });
    const iconPreview = this.icon === ""
      ? null
      : h("img", {
          class: "webapps-icon-preview",
          attrs: { src: iconSrc(this.icon), alt: "" },
        });
    const kind = h("select", { class: "webapps-input" }) as HTMLSelectElement;
    for (const value of ["url", "local"] as const) {
      kind.append(
        h("option", {
          text: value === "url" ? this.t("Сайт", "Website") : this.t("Локальный HTML", "Local HTML"),
          attrs: { value },
        }),
      );
    }
    kind.value = this.kind;
    kind.addEventListener("change", () => {
      this.kind = kind.value === "local" ? "local" : "url";
      this.render();
    });
    const add = h("button", {
      class: "webapps-primary",
      attrs: { type: "button" },
      on: { click: () => void this.add() },
    }, icon("plus", 15), h("span", { text: this.t("Установить", "Install") }));

    const list = h("div", { class: "webapps-list" });
    if (this.apps.length === 0) {
      list.append(h("p", { class: "webapps-empty", text: this.t("Пока нет установленных приложений.", "No apps installed yet.") }));
    }
    for (const app of this.apps) {
      list.append(
        h(
          "div",
          { class: "webapps-row" },
          app.icon === undefined || app.icon === ""
            ? h("span", { class: "webapps-icon", html: icon("globe", 18) })
            : h("img", {
                class: "webapps-icon-img",
                attrs: { src: iconSrc(app.icon), alt: "" },
              }),
          h(
            "div",
            { class: "webapps-copy" },
            h("b", { text: app.name }),
            h("small", { text: app.kind === "local" ? app.url.replace(/^file:\/\//, "") : hostOf(app.url) }),
          ),
          h("button", {
            class: "webapps-ghost",
            attrs: { type: "button" },
            text: this.t("Открыть", "Open"),
            on: { click: () => this.openApp(app) },
          }),
          h("button", {
            class: "webapps-ghost danger",
            attrs: { type: "button", title: this.t("Удалить", "Remove") },
            html: icon("trash", 14),
            on: { click: () => void this.remove(app) },
          }),
        ),
      );
    }

    replace(
      this.root,
      h(
        "div",
        { class: "webapps-shell" },
        h(
          "header",
          { class: "webapps-head" },
          h("div", {}, h("span", { class: "webapps-kicker", text: "InfinityOS" }), h("h1", { text: this.t("Веб-приложения", "Web Apps") }), h("p", { text: this.t("Сайт или локальная HTML-страница как отдельное приложение без адресной строки.", "A site or local HTML page as a standalone app without an address bar.") })),
        ),
        h(
          "section",
          { class: "webapps-card" },
          h(
            "div",
            { class: "webapps-form" },
            kind,
            nameInput,
            urlInput,
            iconInput,
            pickIcon,
            iconPreview,
            iconFile,
            add,
          ),
          this.status === "" ? null : h("p", { class: "webapps-status", text: this.status }),
        ),
        h(
          "section",
          { class: "webapps-card" },
          h("div", { class: "webapps-card-head" }, h("h2", { text: this.t("Установленные", "Installed") }), h("span", { text: String(this.apps.length) })),
          list,
        ),
      ),
    );
  }
}
