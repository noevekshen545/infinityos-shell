import type { ToastItem } from "./types";

export const Toasts = ({ toasts }: { toasts: readonly ToastItem[] }) => (
  <>
    {toasts.map((toast) => (
      <div className="clean-toast" role="status" key={toast.id}>
        {toast.text}
      </div>
    ))}
  </>
);
