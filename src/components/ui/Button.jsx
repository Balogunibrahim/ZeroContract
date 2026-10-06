import { cx } from "./cx";

/**
 * Button.
 * variant: "primary" (deep green) | "secondary" (soft green) | "outline" |
 *          "tertiary" (text) | "danger" (restrained red)
 * size: "md" | "lg" | "sm" (all at least 44px tall)
 * block: full width (mobile form actions). raised: shadow for the one main
 * action on a screen. loading: shows a spinner and blocks clicks.
 */
export function Button({
  variant = "primary",
  size = "md",
  block = false,
  raised = false,
  loading = false,
  iconLeft = null,
  iconRight = null,
  type = "button",
  disabled,
  className,
  children,
  ref,
  ...rest
}) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={cx(
        "zc-btn",
        `zc-btn--${variant}`,
        size !== "md" && `zc-btn--${size}`,
        block && "zc-btn--block",
        raised && "zc-btn--raised",
        className,
      )}
      {...rest}
    >
      {loading ? <span className="zc-spinner-ui zc-btn__spinner" aria-hidden="true" /> : iconLeft}
      <span>{children}</span>
      {!loading && iconRight}
    </button>
  );
}

/**
 * Square icon-only button. `label` is required: it becomes the accessible
 * name (and tooltip) because there is no visible text.
 * variant: "default" (bordered) | "ghost"
 */
export function IconButton({ label, variant = "default", type = "button", className, children, ref, ...rest }) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx("zc-icon-btn", variant === "ghost" && "zc-icon-btn--ghost", className)}
      {...rest}
    >
      {children}
    </button>
  );
}
