"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "@/lib/utils";

/**
 * Panel that slides in from the right, for work done alongside the page
 * behind it (emailing a quotation). Full width on phones.
 * The body doesn't scroll itself: children lay out their own scrolling areas.
 */
export default function Drawer({ open, onClose, title, description, footer, children, className, dismissible = true }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();

    const onKey = (e) => {
      // A dialog opened from inside the drawer handles its own Escape
      if (e.key === "Escape" && dismissible && !document.querySelector("[role='dialog'][aria-modal='true']:not([data-drawer])")) {
        onCloseRef.current?.();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, dismissible]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-ink/45" onClick={dismissible ? onClose : undefined} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-drawer
        tabIndex={-1}
        className={cx(
          "absolute inset-y-0 right-0 flex w-full flex-col bg-surface shadow-xl outline-none",
          "animate-[drawer-in-right_200ms_ease-out] sm:w-[calc(100vw-48px)]",
          className
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 id={titleId} className="section-title">{title}</h2>
            {description && <p className="meta mt-0.5">{description}</p>}
          </div>
          {dismissible && (
            <button onClick={onClose} className="btn btn-ghost btn-sm -mr-2 w-8 px-0" aria-label="Close">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:items-center sm:justify-end [&>.btn]:w-full sm:[&>.btn]:w-auto">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
