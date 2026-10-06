import { cx } from "./cx";

/**
 * App navigation.
 * items: [{ id, label, icon: <svg/>, prominent? }]. `prominent` gives a
 * raised treatment on the mobile bar. Mobile targets are 56px tall.
 * rail: from 1024px the bar becomes a labelled left sidebar; `brand` (e.g.
 * the logo) shows at the top of the sidebar only.
 */
export function BottomNavigation({ items, active, onChange, label = "Main", rail = false, brand = null, className }) {
  return (
    <nav aria-label={label} className={cx("zc-nav", rail && "zc-nav--rail", className)}>
      {rail && brand && <div className="zc-nav__brand">{brand}</div>}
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
