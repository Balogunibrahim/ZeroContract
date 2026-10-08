// Dialog keyboard and focus behaviour (ZC 030, shared in ZC 133 so every
// overlay in the app behaves the same, not only Modal and Sheet):
//   Escape closes (when dismissible), focus moves into the panel and is kept
//   inside it, focus returns to whatever opened it, the page behind doesn't
//   scroll.
import { useEffect, useRef } from "react";

export const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useModalBehaviour(panelRef, { open = true, onClose, dismissible = true, initialFocusRef } = {}) {
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    const panel = panelRef.current;
    // Focus the first real action, not the close button.
    const focusables = panel ? [...panel.querySelectorAll(FOCUSABLE)] : [];
    const first = initialFocusRef?.current || focusables.find((el) => !el.hasAttribute("data-dialog-close")) || focusables[0] || panel;
    first?.focus({ preventScroll: true });

    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";

    const onKey = (e) => {
      if (e.key === "Escape" && dismissible) {
        e.stopPropagation();
        onCloseRef.current?.();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const items = [...panel.querySelectorAll(FOCUSABLE)];
      if (items.length === 0) { e.preventDefault(); return; }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === firstEl || !panel.contains(document.activeElement))) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && (document.activeElement === lastEl || !panel.contains(document.activeElement))) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      if (previouslyFocused && typeof previouslyFocused.focus === "function") previouslyFocused.focus({ preventScroll: true });
    };
  }, [open, dismissible, initialFocusRef, panelRef]);
}
