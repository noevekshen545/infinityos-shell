import { h, icon, replace } from "./dom";
import { ShellApi } from "./shell-api";
import "./translator-app.css";

type Lang = "ru" | "en";
type Mode = "text" | "image";

type Options = {
  api: ShellApi;
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify?: (message: string) => void;
  initialPath?: string;
};

type Language = { code: string; name: string };

const asRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const asArray = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const asText = (value: unknown): string => (typeof value === "string" ? value : "");
const asNumber = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

const OCR_TO_LANG: Record<string, string> = {
  eng: "en",
  rus: "ru",
  deu: "de",
  fra: "fr",
  spa: "es",
  ita: "it",
  por: "pt",
  pol: "pl",
  ukr: "uk",
  tur: "tr",
};

export class TranslatorApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private languages: Record<string, unknown> = {};
  private ocr: Language[] = [];
  private targets: Language[] = [];
  private source = "eng";
  private sourceLang = "en";
  private target = "ru";
  private imagePath = "";
  private imagePreview = "";
  private inputText = "";
  private result: Record<string, unknown> = {};
  private tab: "translation" | "original" | "image" = "translation";
  private mode: Mode;
  private busy = false;
  private replace = true;
  private online = false;
  private status = "";
  private statusTone: "info" | "good" | "bad" = "info";
  private inputEl: HTMLTextAreaElement | null = null;
  private runButton: HTMLButtonElement | null = null;

  constructor(options: Options) {
    this.options = options;
    this.sourceLang = "en";
    this.mode = options.initialPath !== undefined && options.initialPath !== ""
      ? "image"
      : "text";
    this.root = h("div", { class: "translator-app" });
    if (options.initialPath !== undefined && options.initialPath !== "") {
      this.imagePath = options.initialPath;
    }
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.render();
    void this.loadLanguages();
    if (this.mode === "image" && this.imagePath !== "") void this.loadImagePreview();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private async loadLanguages(): Promise<void> {
    const result = await this.options.api.get<Record<string, unknown>>("/api/translator/languages");
    if (!result.ok || result.value === null) {
      this.status = result.error || this.l("Не удалось загрузить языки", "Could not load languages");
      this.statusTone = "bad";
      this.render();
      return;
    }
    this.languages = asRecord(result.value);
    this.ocr = asArray(this.languages.ocr).map((item) => {
      const row = asRecord(item);
      return { code: asText(row.code), name: asText(row.name) };
    }).filter((item) => item.code !== "");
    this.targets = asArray(this.languages.targets).map((item) => {
      const row = asRecord(item);
      return { code: asText(row.code), name: asText(row.name) };
    }).filter((item) => item.code !== "");
    const defaultSource = asText(this.languages.default_source);
    if (defaultSource !== "") {
      const first = defaultSource.split("+")[0] ?? "";
      this.source = this.ocr.some((item) => item.code === defaultSource)
        ? defaultSource
        : (this.ocr.find((item) => item.code === first)?.code ?? this.source);
      const mapped = OCR_TO_LANG[this.source] ?? this.source;
      if (this.targets.some((item) => item.code === mapped)) this.sourceLang = mapped;
    }
    if (!this.targets.some((item) => item.code === this.target)) {
      this.target = this.targets[0]?.code ?? "ru";
    }
    if (!this.targets.some((item) => item.code === this.sourceLang)) {
      this.sourceLang = this.targets[0]?.code ?? "en";
    }
    this.render();
  }

  private render(): void {
    const side = h("aside", { class: "translator-side" });
    const main = h("main", { class: "translator-main" });

    side.append(
      h("div", { class: "translator-brand" },
        h("span", { class: "translator-mark", text: "∞" }),
        h("div", {}, h("b", { text: this.l("Переводчик", "Translator") }),
          h("span", { text: this.l("текст, OCR и перевод", "text, OCR and translation") }))),
      this.modeSwitch(),
      this.mode === "text" ? this.textCard() : this.imageCard(),
      this.languageCard(),
      this.optionsCard(),
      this.runCard(),
      h("p", { class: `translator-status ${this.statusTone}`.trim(), text: this.status }),
      h("p", { class: "translator-note", text: this.l(
        "Шаблонный перевод знает общие фразы и слова; незнакомые слова остаются как есть. Онлайн-режим использует MyMemory и передаёт текст в интернет.",
        "Template translation knows common phrases and words; unknown words stay as-is. Online mode uses MyMemory and sends text to the internet.",
      ) }),
    );

    const headerActions = this.mode === "image"
      ? [
          this.button(this.l("Выбрать файл", "Choose file"), () => void this.pickFile(), "ghost", "folder"),
          this.button(this.l("Вставить из буфера", "Paste image"), () => void this.pasteImage(), "ghost", "clipboard"),
        ]
      : [];

    main.append(
      h("header", { class: "translator-head" },
        h("div", {},
          h("h1", { text: this.mode === "text"
            ? this.l("Перевести текст", "Translate text")
            : this.l("Перевести картинку", "Translate an image") }),
          h("p", { text: this.mode === "text"
            ? this.l("Введите текст, выберите язык и получите перевод.", "Enter text, pick languages and get a translation.")
            : this.l("Распознать текст, перевести и заменить его прямо на изображении.", "Recognize text, translate it and replace it on the image.") })),
        h("div", { class: "translator-head-actions" }, ...headerActions)),
      this.tabs(),
      this.resultView(),
    );

    replace(this.root, h("div", { class: "translator-dashboard" }, side, main));
    this.updateTextControls();
  }

  private modeSwitch(): HTMLElement {
    const button = (mode: Mode, label: string): HTMLButtonElement =>
      h("button", {
        class: `translator-mode ${this.mode === mode ? "active" : ""}`.trim(),
        attrs: { type: "button" },
        on: {
          click: () => {
            if (this.mode === mode) return;
            this.mode = mode;
            this.result = {};
            this.tab = "translation";
            this.status = "";
            this.statusTone = "info";
            this.render();
          },
        },
      }, h("span", { text: label })) as HTMLButtonElement;
    return h("div", { class: "translator-modes", attrs: { role: "group", "aria-label": this.l("Режим", "Mode") } },
      button("text", this.l("Текст", "Text")),
      button("image", this.l("Картинка", "Image")));
  }

  private textCard(): HTMLElement {
    const area = h("textarea", {
      class: "translator-textarea",
      attrs: { placeholder: this.l("Введите или вставьте текст…", "Type or paste text…") },
    }) as HTMLTextAreaElement;
    area.value = this.inputText;
    this.inputEl = area;
    const count = h("span", { class: "translator-count", text: String(this.inputText.length) });
    area.addEventListener("input", () => {
      this.inputText = area.value;
      count.textContent = String(this.inputText.length);
      this.updateTextControls();
    });
    return h("section", { class: "translator-card" },
      h("div", { class: "translator-card-head" },
        h("b", { text: this.l("Текст", "Text") }),
        count),
      area,
      h("div", { class: "translator-text-actions" },
        this.button(this.l("Вставить", "Paste"), () => void this.pasteText(), "ghost", "clipboard"),
        this.button(this.l("Очистить", "Clear"), () => this.clearText(), "ghost", "trash")));
  }

  private imageCard(): HTMLElement {
    const preview = this.imagePreview === ""
      ? h("div", { class: "translator-drop" },
          icon("globe", 34),
          h("b", { text: this.l("Картинка не выбрана", "No image selected") }),
          h("span", { text: this.l("Выберите файл или вставьте изображение из буфера.", "Choose a file or paste an image from the clipboard.") }))
      : h("div", { class: "translator-preview" },
          h("img", { class: "translator-image", attrs: { src: this.imagePreview, alt: "" } }));
    return h("section", { class: "translator-card" },
      h("div", { class: "translator-card-head" },
        h("b", { text: this.l("Изображение", "Image") }),
        this.imagePath === "" ? null : h("span", { class: "translator-path", text: this.imagePath })),
      preview);
  }

  private languageCard(): HTMLElement {
    const source = h("select", { class: "translator-select" }) as HTMLSelectElement;
    for (const item of this.ocr) {
      source.append(h("option", { attrs: { value: item.code, ...(item.code === this.source ? { selected: "selected" } : {}) }, text: item.name }));
    }
    if (this.ocr.length === 0) {
      source.append(h("option", { attrs: { value: this.source }, text: this.source }));
    }
    source.value = this.source;
    source.addEventListener("change", () => { this.source = source.value; });

    const sourceLang = h("select", { class: "translator-select" }) as HTMLSelectElement;
    for (const item of this.targets) {
      sourceLang.append(h("option", { attrs: { value: item.code, ...(item.code === this.sourceLang ? { selected: "selected" } : {}) }, text: item.name }));
    }
    sourceLang.value = this.sourceLang;
    sourceLang.addEventListener("change", () => { this.sourceLang = sourceLang.value; });

    const target = h("select", { class: "translator-select" }) as HTMLSelectElement;
    for (const item of this.targets) {
      target.append(h("option", { attrs: { value: item.code, ...(item.code === this.target ? { selected: "selected" } : {}) }, text: item.name }));
    }
    target.value = this.target;
    target.addEventListener("change", () => { this.target = target.value; });

    return h("section", { class: "translator-card" },
      h("div", { class: "translator-card-head" }, h("b", { text: this.l("Языки", "Languages") })),
      this.mode === "image"
        ? h("label", { class: "translator-field" }, h("span", { text: this.l("Распознать (OCR)", "Recognize (OCR)") }), source)
        : null,
      h("label", { class: "translator-field" }, h("span", { text: this.l("Текст на языке", "Text language") }), sourceLang),
      h("label", { class: "translator-field" }, h("span", { text: this.l("Перевести на", "Translate to") }), target));
  }

  private optionsCard(): HTMLElement {
    const replaceBox = h("input", { attrs: { type: "checkbox", ...(this.replace ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    replaceBox.addEventListener("change", () => { this.replace = replaceBox.checked; });
    const onlineBox = h("input", { attrs: { type: "checkbox", ...(this.online ? { checked: "checked" } : {}) } }) as HTMLInputElement;
    onlineBox.addEventListener("change", () => { this.online = onlineBox.checked; });
    return h("section", { class: "translator-card" },
      h("div", { class: "translator-card-head" }, h("b", { text: this.l("Параметры", "Options") })),
      this.mode === "image"
        ? h("label", { class: "translator-toggle" }, replaceBox,
            h("span", {}, h("b", { text: this.l("Заменить текст на картинке", "Replace text on the image") }),
              h("small", { text: this.l("Закрасить оригинал и нарисовать перевод.", "Cover the original and draw the translation.") })))
        : null,
      h("label", { class: "translator-toggle" }, onlineBox,
        h("span", {}, h("b", { text: this.l("Онлайн-перевод", "Online translation") }),
          h("small", { text: this.l("MyMemory, нужен интернет; шаблоны остаются запасным вариантом.", "MyMemory, needs internet; templates remain the fallback.") }))));
  }

  private runCard(): HTMLElement {
    const isText = this.mode === "text";
    const button = this.button(
      isText ? this.l("Перевести текст", "Translate text") : this.l("Распознать и перевести", "Recognize and translate"),
      () => { if (isText) void this.translateText(); else void this.translate(); },
      "primary",
      "spark",
      this.busy || (isText ? this.inputText.trim() === "" : this.imagePath === ""),
    );
    this.runButton = button;
    return h("section", { class: "translator-card translator-run-card" },
      button,
      this.result.output_path === undefined ? null : h("div", { class: "translator-output" },
        h("span", { text: this.l("Сохранено", "Saved") }),
        h("code", { text: asText(this.result.output_path) }),
        this.button(this.l("Открыть", "Open"), () => void this.openOutput(), "ghost", "eye")));
  }

  private tabs(): HTMLElement {
    const tabs: { id: "translation" | "original" | "image"; ru: string; en: string }[] = this.mode === "text"
      ? [
          { id: "translation", ru: "Перевод", en: "Translation" },
          { id: "original", ru: "Оригинал", en: "Original" },
        ]
      : [
          { id: "translation", ru: "Перевод", en: "Translation" },
          { id: "original", ru: "Оригинал", en: "Original" },
          { id: "image", ru: "Картинка", en: "Image" },
        ];
    return h("div", { class: "translator-tabs" },
      ...tabs.map((tab) => h("button", {
        class: `translator-tab ${this.tab === tab.id ? "active" : ""}`.trim(),
        attrs: { type: "button" },
        on: { click: () => { this.tab = tab.id; this.render(); } },
      }, h("span", { text: this.l(tab.ru, tab.en) }))));
  }

  private resultView(): HTMLElement {
    const result = this.result;
    if (result.ok !== true) {
      return h("div", { class: "translator-empty" },
        icon("globe", 42),
        h("b", { text: this.l("Здесь появится перевод", "The translation appears here") }),
        h("span", { text: this.mode === "text"
          ? this.l("Введите текст и нажмите «Перевести текст».", "Enter text and press Translate text.")
          : this.l("Выберите картинку, язык и нажмите «Распознать и перевести».", "Choose an image and language, then press Recognize and translate.") }));
    }
    if (this.tab === "image") {
      const preview = asText(result.preview);
      return preview === ""
        ? h("div", { class: "translator-empty" }, h("b", { text: this.l("Картинка не создана", "No image was created") }),
            h("span", { text: this.l("Включите «Заменить текст на картинке».", "Enable Replace text on the image.") }))
        : h("div", { class: "translator-image-result" }, h("img", { attrs: { src: preview, alt: "" } }));
    }
    const text = this.tab === "translation" ? asText(result.translated) : asText(result.original);
    const title = this.tab === "translation" ? this.l("Перевод", "Translation") : this.l("Оригинал", "Original");
    return h("section", { class: "translator-result" },
      h("div", { class: "translator-result-head" },
        h("div", {}, h("b", { text: title }),
          this.tab === "translation"
            ? h("span", { class: "translator-badge", text: `${this.l("покрытие", "coverage")}: ${asNumber(result.coverage).toFixed(1)}%` })
            : null),
        h("div", { class: "translator-result-actions" },
          this.button(this.l("Копировать", "Copy"), () => void this.copy(text), "ghost", "clipboard"),
          this.mode === "image"
            ? this.button(this.l("Открыть картинку", "Open image"), () => void this.openOutput(), "ghost", "eye", asText(result.output_path) === "")
            : null)),
      h("pre", { class: "translator-text", text: text || this.l("Пусто", "Empty") }),
      asArray(result.unknown).length === 0 ? null : h("p", { class: "translator-note", text:
        `${this.l("Не переведены", "Untranslated")}: ${asArray(result.unknown).map(asText).join(", ")}` }));
  }

  private button(
    label: string,
    run: () => void,
    kind: "primary" | "ghost" = "ghost",
    iconName = "spark",
    disabled = false,
  ): HTMLButtonElement {
    const button = h("button", {
      class: `translator-${kind}`,
      attrs: { type: "button" },
      on: { click: run },
    }, icon(iconName, 14), h("span", { text: label })) as HTMLButtonElement;
    button.disabled = disabled;
    return button;
  }

  private updateTextControls(): void {
    if (this.runButton === null) return;
    this.runButton.disabled = this.busy || (this.mode === "text" && this.inputText.trim() === "");
  }

  private async pickFile(): Promise<void> {
    try {
      const output = await this.options.run([
        "zenity", "--file-selection",
        "--file-filter=Images | *.png *.jpg *.jpeg *.webp *.bmp",
        "--title=InfinityOS: " + this.l("выберите картинку", "choose an image"),
      ]);
      const path = output.trim().split("\n").pop() ?? "";
      if (path === "") return;
      this.imagePath = path;
      this.result = {};
      this.status = "";
      this.statusTone = "info";
      await this.loadImagePreview();
    } catch {
      this.status = this.l("Не удалось открыть файл", "Could not open the file");
      this.statusTone = "bad";
      this.render();
    }
  }

  private async loadImagePreview(): Promise<void> {
    if (this.imagePath === "") return;
    const ext = this.imagePath.split(".").pop()?.toLowerCase() ?? "";
    const mime = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
    try {
      const encoded = (await this.options.run(["base64", "-w", "0", this.imagePath])).trim();
      if (encoded !== "") this.imagePreview = `data:${mime};base64,${encoded}`;
    } catch {
      this.imagePreview = "";
    }
    this.render();
  }

  private async pasteImage(): Promise<void> {
    const path = "/tmp/infinity-translator-clipboard.png";
    try {
      await this.options.run(["sh", "-c", `wl-paste --type image/png > ${path} 2>/dev/null || true`]);
      const size = (await this.options.run(["sh", "-c", `test -s ${path} && wc -c < ${path} || true`])).trim();
      if (size === "" || size === "0") {
        this.status = this.l("В буфере нет изображения", "The clipboard has no image");
        this.statusTone = "bad";
        this.render();
        return;
      }
      this.imagePath = path;
      this.result = {};
      this.status = "";
      this.statusTone = "info";
      await this.loadImagePreview();
    } catch {
      this.status = this.l("Не удалось вставить изображение", "Could not paste the image");
      this.statusTone = "bad";
      this.render();
    }
  }

  private async pasteText(): Promise<void> {
    try {
      const text = await this.options.run(["sh", "-c", "wl-paste --no-newline 2>/dev/null || true"]);
      if (text.trim() === "") {
        this.status = this.l("В буфере нет текста", "The clipboard has no text");
        this.statusTone = "bad";
        this.render();
        return;
      }
      this.inputText = text;
      this.result = {};
      this.status = "";
      this.statusTone = "info";
      this.render();
    } catch {
      this.status = this.l("Не удалось вставить текст", "Could not paste the text");
      this.statusTone = "bad";
      this.render();
    }
  }

  private clearText(): void {
    this.inputText = "";
    this.result = {};
    this.status = "";
    this.statusTone = "info";
    this.render();
  }

  private async translate(): Promise<void> {
    if (this.imagePath === "" || this.busy) return;
    this.busy = true;
    this.status = this.l("Распознаю и перевожу…", "Recognizing and translating…");
    this.statusTone = "info";
    this.render();
    try {
      const result = await this.options.api.post<Record<string, unknown>>(
        "/api/translator/run",
        {
          path: this.imagePath,
          source: this.source,
          source_lang: this.sourceLang,
          target: this.target,
          replace: this.replace,
          online: this.online,
        },
        { timeoutSeconds: 180 },
      );
      if (result.ok && result.value !== null) {
        this.result = result.value;
        this.status = this.result.ok === true
          ? this.l("Готово", "Done")
          : asText(this.result.error) || this.l("Ошибка", "Error");
        this.statusTone = this.result.ok === true ? "good" : "bad";
        if (this.result.ok === true && asText(this.result.output_path) !== "") this.tab = "image";
      } else {
        this.result = {};
        this.status = result.error || this.l("Ошибка перевода", "Translation failed");
        this.statusTone = "bad";
      }
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.statusTone = "bad";
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async translateText(): Promise<void> {
    const text = this.inputText.trim();
    if (text === "" || this.busy) return;
    this.busy = true;
    this.status = this.l("Перевожу…", "Translating…");
    this.statusTone = "info";
    this.render();
    try {
      const result = await this.options.api.post<Record<string, unknown>>(
        "/api/translator/translate",
        {
          text: this.inputText,
          source: this.sourceLang,
          target: this.target,
          online: this.online,
        },
        { timeoutSeconds: 60 },
      );
      if (result.ok && result.value !== null) {
        const value = asRecord(result.value);
        if (value.ok === true) {
          this.result = {
            ...value,
            original: this.inputText,
            translated: asText(value.text),
            output_path: "",
          };
          this.status = this.l("Готово", "Done");
          this.statusTone = "good";
          this.tab = "translation";
        } else {
          this.result = {};
          this.status = asText(value.error) || this.l("Ошибка перевода", "Translation failed");
          this.statusTone = "bad";
        }
      } else {
        this.result = {};
        this.status = result.error || this.l("Ошибка перевода", "Translation failed");
        this.statusTone = "bad";
      }
    } catch (error) {
      this.status = error instanceof Error ? error.message : String(error);
      this.statusTone = "bad";
    } finally {
      this.busy = false;
      this.render();
    }
  }

  private async openOutput(): Promise<void> {
    const path = asText(this.result.output_path);
    if (path === "") return;
    try {
      await this.options.run(["xdg-open", path]);
    } catch {
      this.status = this.l("Не удалось открыть файл", "Could not open the file");
      this.statusTone = "bad";
      this.render();
    }
  }

  private async copy(text: string): Promise<void> {
    if (text === "") return;
    try {
      await navigator.clipboard.writeText(text);
      this.status = this.l("Скопировано", "Copied");
      this.statusTone = "good";
      this.render();
    } catch {
      this.status = this.l("Не удалось скопировать", "Could not copy");
      this.statusTone = "bad";
      this.render();
    }
  }
}
