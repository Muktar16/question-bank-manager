"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

export function Modal({
  title,
  children,
  footer,
  onClose,
}: {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h3>{title}</h3>
          <button className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

type Toast = { msg: string; action?: { label: string; run: () => void } };

export function useToast() {
  const [t, setT] = useState<Toast | null>(null);
  useEffect(() => {
    if (!t) return;
    const timer = setTimeout(() => setT(null), t.action ? 5000 : 2000);
    return () => clearTimeout(timer);
  }, [t]);
  const toast = useCallback((msg: string, action?: Toast["action"]) => setT({ msg, action }), []);
  return {
    toast,
    toastNode: t ? (
      <div className="toast" role="status">
        {t.msg}
        {t.action && (
          <button
            type="button"
            onClick={() => {
              t.action!.run();
              setT(null);
            }}
          >
            {t.action.label}
          </button>
        )}
      </div>
    ) : null,
  };
}
