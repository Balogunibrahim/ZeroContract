// Shared layout for the sign in screens (log in, sign up, forgot password,
// check your email, set a new password). The page scrolls, not the card, so
// the iPhone keyboard never traps the form in a small scrolling box.
import { LogoLockup } from "../brand";

export default function AuthLayout({ title, subtitle, children }) {
  return (
    <main className="zc-auth">
      <div className="zc-auth__card">
        <header className="zc-auth__header">
          <span className="zc-auth__glow" aria-hidden="true" />
          <LogoLockup size={28} dark />
          <h1 className="zc-h2 zc-auth__title">{title}</h1>
          {subtitle && <p className="zc-auth__subtitle">{subtitle}</p>}
        </header>
        <div className="zc-auth__body">{children}</div>
      </div>
    </main>
  );
}
