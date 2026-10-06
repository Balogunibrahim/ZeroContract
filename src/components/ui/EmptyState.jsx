import { cx } from "./cx";

/**
 * First-time / nothing-here state. Always say what to do next
 * (spec: empty states explain the next step), usually with one `action`.
 */
export function EmptyState({ icon = null, title, description, action = null, className }) {
  return (
    <div className={cx("zc-empty", className)}>
      {icon && <span className="zc-empty__icon" aria-hidden="true">{icon}</span>}
      <h3 className="zc-h3">{title}</h3>
      {description && <p className="zc-empty__desc">{description}</p>}
      {action && <div className="zc-empty__action">{action}</div>}
    </div>
  );
}
