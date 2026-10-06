import { cx, space } from "./cx";

/**
 * Screen container: mobile first padding (20 / 24 / 32px), centred, and
 * room for the bottom navigation. Desktop gets a wider column, not a
 * different layout (spec).
 * size: "narrow" (560) | "default" (720) | "wide" (1040). nav: reserve space
 * for the bottom navigation. Renders a <div> by default because the app
 * shell (components/layout/AppShell) owns the page's <main> landmark.
 */
export function Page({ size = "default", nav = true, as = "div", className, children, ...rest }) {
  const Tag = as;
  return (
    <Tag className={cx("zc-page", size !== "default" && `zc-page--${size}`, !nav && "zc-page--no-nav", className)} {...rest}>
      {children}
    </Tag>
  );
}

/** Vertical stack. gap: spacing step (1–12). */
export function Stack({ gap = 4, as = "div", className, style, children, ...rest }) {
  const Tag = as;
  return (
    <Tag className={cx("zc-stack", className)} style={{ gap: space(gap), ...style }} {...rest}>
      {children}
    </Tag>
  );
}

/** Horizontal row that wraps. */
export function Cluster({ gap = 3, justify = "flex-start", align = "center", as = "div", className, style, children, ...rest }) {
  const Tag = as;
  return (
    <Tag className={cx("zc-cluster", className)} style={{ gap: space(gap), justifyContent: justify, alignItems: align, ...style }} {...rest}>
      {children}
    </Tag>
  );
}

/** Responsive grid: `cols` on mobile, `md` from 768px, `lg` from 1024px. */
export function Grid({ cols = 1, md, lg, gap = 4, as = "div", className, style, children, ...rest }) {
  const Tag = as;
  return (
    <Tag
      className={cx("zc-grid", className)}
      data-cols-md={md ? "" : undefined}
      data-cols-lg={lg ? "" : undefined}
      style={{ "--zc-grid-cols": cols, "--zc-grid-cols-md": md, "--zc-grid-cols-lg": lg, gap: space(gap), ...style }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
