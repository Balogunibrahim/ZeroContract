// V2 application shell (ZC 033).
// Mobile and tablet: sticky top bar (logo + profile) and bottom navigation.
// Desktop (>= 1024px): labelled left sidebar with the logo; no top bar.
// The shell owns the single <main> landmark; screens render inside it.
import { Home, CalendarDays, Wallet, UserRound } from "lucide-react";
import { BottomNavigation } from "../ui";
import { LogoLockup } from "../../theme";
import { navParent } from "../../app/navigation";

function ZeroMark() {
  return (
    <span style={{ fontFamily: "var(--zc-font-display)", fontWeight: 700, fontSize: 22, lineHeight: 1 }}>Z</span>
  );
}

const NAV_ITEMS = [
  { id: "home", label: "Home", icon: <Home size={21} /> },
  { id: "work", label: "Work", icon: <CalendarDays size={21} /> },
  { id: "money", label: "Money", icon: <Wallet size={21} /> },
  { id: "zero", label: "Zero", icon: <ZeroMark /> },
  { id: "profile", label: "Profile", icon: <UserRound size={21} /> },
];

/**
 * @param {object} props
 * @param {string} props.screen      current screen id (may be a secondary page such as "travel")
 * @param {Function} props.onNavigate (id) => void
 * @param {string} [props.firstName]
 * @param {React.ReactNode} [props.banner]  e.g. the offline notice, shown above the screen
 */
export default function AppShell({ screen, onNavigate, firstName = "", banner = null, children }) {
  const active = navParent(screen);
  const initial = (firstName || "?").charAt(0).toUpperCase();
  return (
    <div className="zc-shell">
      <a className="zc-skip-link" href="#main-content">Skip to content</a>
      <header className="zc-topbar">
        <div className="zc-topbar__inner">
          <LogoLockup size={26} />
          <button
            type="button"
            className="zc-avatar-btn"
            aria-label="Profile"
            aria-current={active === "profile" ? "page" : undefined}
            onClick={() => onNavigate("profile")}
          >
            {initial}
          </button>
        </div>
      </header>
      <BottomNavigation rail brand={<LogoLockup size={28} />} items={NAV_ITEMS} active={active} onChange={onNavigate} />
      <main id="main-content" className="zc-shell__main" tabIndex={-1}>
        {banner}
        {children}
      </main>
    </div>
  );
}
