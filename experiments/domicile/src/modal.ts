import { h, icon } from "./dom";

export type ModalOptions = {
  title: string;
  message: string;
  detail?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  acknowledge?: string;
  /** Render a single acknowledgement button instead of confirm/cancel. */
  confirmOnly?: boolean;
};

export type PromptOptions = {
  title: string;
  message: string;
  value?: string;
  placeholder?: string;
  confirmText?: string;
  cancelText?: string;
  /** Mask the input (Wi-Fi passwords, tokens). */
  password?: boolean;
};

type ActiveModal = {
  close: (confirmed: boolean) => void;
};

/**
 * Small promise-based modal host. Used for destructive confirmations so the
 * shell never falls back to the WebKit `confirm()` dialog.
 */
export class ModalHost {
  private readonly host: HTMLElement;
  private active: ActiveModal | null = null;
  private counter = 0;

  constructor(host: HTMLElement) {
    this.host = host;
  }

  close(): void {
    this.active?.close(false);
  }

  confirm(options: ModalOptions): Promise<boolean> {
    if (this.active !== null) this.active.close(false);
    return new Promise((resolve) => {
      const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const titleId = `infinity-modal-title-${++this.counter}`;
      const messageId = `infinity-modal-message-${this.counter}`;
      const danger = options.danger === true;

      const acknowledge = h("input", {
        class: "checkbox",
        attrs: { type: "checkbox" },
      }) as HTMLInputElement;
      const acknowledgeRow =
        options.acknowledge === undefined
          ? null
          : h(
              "label",
              { class: "modal-ack" },
              acknowledge,
              h("span", { text: options.acknowledge }),
            );

      const cancel = h("button", {
        class: "secondary-button modal-button modal-cancel",
        text: options.cancelText ?? "Cancel",
        on: { click: () => close(false) },
      }) as HTMLButtonElement;
      if (options.confirmOnly === true) {
        cancel.hidden = true;
        cancel.style.display = "none";
      }

      const accept = h("button", {
        class: `primary-button modal-button modal-confirm ${danger ? "danger" : ""}`,
        text: options.confirmText ?? "Continue",
        attrs: { disabled: options.acknowledge !== undefined ? "true" : undefined },
        on: { click: () => close(true) },
      }) as HTMLButtonElement;

      if (options.acknowledge !== undefined) {
        acknowledge.addEventListener("change", () => {
          accept.disabled = !acknowledge.checked;
        });
      }

      const card = h(
        "div",
        {
          class: `modal-card ${danger ? "danger" : ""}`,
          attrs: {
            role: danger ? "alertdialog" : "dialog",
            "aria-modal": "true",
            "aria-labelledby": titleId,
            "aria-describedby": messageId,
          },
        },
        h(
          "div",
          { class: "modal-head" },
          h("div", { class: "modal-badge" }, icon(danger ? "warning" : "info", 22)),
          h(
            "div",
            { class: "modal-copy" },
            h("h2", { attrs: { id: titleId }, text: options.title }),
            h("p", { attrs: { id: messageId }, text: options.message }),
          ),
        ),
        options.detail === undefined ? null : h("div", { class: "modal-detail", text: options.detail }),
        acknowledgeRow,
        h("div", { class: "modal-actions" }, cancel, accept),
      );

      const backdrop = h("div", { class: "modal-backdrop" }, card);
      let resolved = false;
      const close = (confirmed: boolean): void => {
        if (resolved) return;
        resolved = true;
        this.active = null;
        backdrop.remove();
        previousFocus?.focus();
        resolve(confirmed);
      };
      this.active = { close };

      backdrop.addEventListener("pointerdown", (event) => {
        if (event.target === backdrop) close(false);
      });
      backdrop.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close(false);
          return;
        }
        if (event.key !== "Tab") return;
        const focusable: HTMLElement[] = [];
        if (acknowledgeRow !== null) focusable.push(acknowledge);
        if (options.confirmOnly !== true) focusable.push(cancel);
        focusable.push(accept);
        const enabled = focusable.filter((item) => !item.hasAttribute("disabled"));
        const first = enabled[0];
        const last = enabled[enabled.length - 1];
        if (first === undefined || last === undefined) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });

      this.host.append(backdrop);
      if (options.confirmOnly === true) accept.focus();
      else cancel.focus();
    });
  }

  /** Ask for a single line of text. Returns null on cancel or empty input. */
  prompt(options: PromptOptions): Promise<string | null> {
    if (this.active !== null) this.active.close(false);
    return new Promise((resolve) => {
      const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const titleId = `infinity-prompt-title-${++this.counter}`;
      const messageId = `infinity-prompt-message-${this.counter}`;
      const input = h("input", {
        class: "modal-input",
        attrs: {
          type: options.password === true ? "password" : "text",
          placeholder: options.placeholder ?? "",
          "aria-labelledby": titleId,
          "aria-describedby": messageId,
        },
      }) as HTMLInputElement;
      input.value = options.value ?? "";
      let reveal: HTMLButtonElement | null = null;
      if (options.password === true) {
        reveal = h(
          "button",
          {
            class: "modal-reveal",
            attrs: {
              type: "button",
              "aria-label": "Show password",
              "aria-pressed": "false",
              title: "Show password",
            },
            on: {
              click: () => {
                const showing = input.type === "password";
                input.type = showing ? "text" : "password";
                reveal?.replaceChildren(icon(showing ? "eyeOff" : "eye", 18));
                reveal?.setAttribute("aria-label", showing ? "Hide password" : "Show password");
                reveal?.setAttribute("title", showing ? "Hide password" : "Show password");
                reveal?.setAttribute("aria-pressed", showing ? "true" : "false");
                input.focus();
              },
            },
          },
          icon("eye", 18),
        ) as HTMLButtonElement;
      }
      const cancel = h("button", {
        class: "secondary-button modal-button modal-cancel",
        text: options.cancelText ?? "Cancel",
        on: { click: () => close(null) },
      }) as HTMLButtonElement;
      const accept = h("button", {
        class: "primary-button modal-button modal-confirm",
        text: options.confirmText ?? "OK",
        on: { click: () => close(input.value.trim() === "" ? null : input.value.trim()) },
      }) as HTMLButtonElement;
      const update = (): void => {
        accept.disabled = input.value.trim() === "";
      };
      input.addEventListener("input", update);
      update();
      const card = h(
        "div",
        {
          class: "modal-card prompt-card",
          attrs: {
            role: "dialog",
            "aria-modal": "true",
            "aria-labelledby": titleId,
            "aria-describedby": messageId,
          },
        },
        h(
          "div",
          { class: "modal-head" },
          h("div", { class: "modal-badge" }, icon("info", 22)),
          h(
            "div",
            { class: "modal-copy" },
            h("h2", { attrs: { id: titleId }, text: options.title }),
            h("p", { attrs: { id: messageId }, text: options.message }),
          ),
        ),
        h(
          "div",
          { class: `modal-field${options.password === true ? " modal-password-field" : ""}` },
          input,
          reveal,
        ),
        h("div", { class: "modal-actions" }, cancel, accept),
      );
      const backdrop = h("div", { class: "modal-backdrop" }, card);
      let resolved = false;
      const close = (value: string | null): void => {
        if (resolved) return;
        resolved = true;
        this.active = null;
        backdrop.remove();
        previousFocus?.focus();
        resolve(value);
      };
      this.active = { close: (confirmed) => { if (!confirmed) close(null); } };
      backdrop.addEventListener("pointerdown", (event) => {
        if (event.target === backdrop) close(null);
      });
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          if (input.value.trim() !== "") close(input.value.trim());
        } else if (event.key === "Escape") {
          event.preventDefault();
          close(null);
        }
      });
      backdrop.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close(null);
          return;
        }
        if (event.key !== "Tab") return;
        const focusable = [input, cancel, accept].filter((item) => !item.hasAttribute("disabled"));
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (first === undefined || last === undefined) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      });
      this.host.append(backdrop);
      input.focus();
      input.select();
    });
  }
}
