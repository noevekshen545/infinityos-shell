import type { DetailedHTMLProps, HTMLAttributes } from "react";

// Domicile's native window elements, declared locally so the clean shell does
// not need the unpublished sdk-react elements package.
declare module "react" {
  interface WebViewHTMLAttributes<T> extends HTMLAttributes<T> {
    window?: string | undefined;
    extensionpopup?: string | undefined;
    private?: string | undefined;
    resizing?: string | undefined;
    profile?: string | undefined;
  }

  namespace JSX {
    interface IntrinsicElements {
      app: DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        "app-id"?: string | undefined;
        "picture-in-picture"?: string | undefined;
        frame?: string | undefined;
        resizing?: string | undefined;
      };
    }
  }
}
