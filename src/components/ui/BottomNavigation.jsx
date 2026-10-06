import { cx } from "./cx";

/**
 * App navigation foundation.
 * items: [{ id, label, icon: <svg/>, prominent? }]. `prominent` gives the
 * raised centre treatment (used for Zero). Targets are 56px tall.
 * rail: from 1024px the bar becomes a left rail (opt-in, for the V2 shell).
 */
export function BottomNavigation({ items, active, onChange, label = "Main", rail = false, className }) {
  return (
    <nav aria-label={label} className={cx("zc-nav", rail && "zc-nav--rail", className)}>
      <ul className="zc-nav__list" style={{ "--zc-nav-count": items.length }}>
        {items.map((item) => {
          const current = item.id === active;
          return (
            <li key={item.id}>
              <button
                type="button"
                className={cx("zc-nav__item", item.prominent && "zc-nav__item--prominent")}
                aria-current={current ? "page" : undefined}
                onClick={() => onChange(item.id)}
              >
                <span className="zc-nav__icon" aria-hidden="true">{item.icon}</span>
                <span className="zc-nav__label">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
