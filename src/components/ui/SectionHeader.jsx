import { cx } from "./cx";

/**
 * Heading for a section of a screen, with an optional small action
 * (e.g. "See all"). `as` sets the heading level so the page outline stays
 * correct (h2 by default; the screen title is the h1).
 */
export function SectionHeader({ eyebrow, title, description, action, as = "h2", className, id }) {
  const Heading = as;
  return (
    <div className={cx("zc-section-header", className)}>
      <div className="zc-section-header__text">
        {eyebrow && <p className="zc-eyebrow">{eyebrow}</p>}
        {title && <Heading className="zc-h3" id={id}>{title}</Heading>}
        {description && <p className="zc-section-header__desc">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/** Screen title block: eyebrow + h1. */
export function PageHeader({ eyebrow, title, action, className }) {
  return (
    <div className={cx("zc-section-header", className)} style={{ marginBottom: "var(--zc-space-6)" }}>
      <div className="zc-section-header__text">
        {eyebrow && <p className="zc-eyebrow">{eyebrow}</p>}
        <h1 className="zc-h1">{title}</h1>
      </div>
      {action}
    </div>
  );
}
