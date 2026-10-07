import { cx } from "./cx";

/**
 * One tap choice (filters, periods, quick picks). `pressed` marks the
 * selected one with aria-pressed, so state is never colour alone.
 * Styles: .zc-chip in ui.css.
 */
export function Chip({ pressed = false, className, children, ...rest }) {
  return (
    <button type="button" className={cx("zc-chip", className)} aria-pressed={pressed} {...rest}>
      {children}
    </button>
  );
}
