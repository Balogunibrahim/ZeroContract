// ZC 132: a crash while drawing a screen used to leave a blank page with no
// way forward. These boundaries catch it and offer a next step. Nothing is
// lost: shifts are saved on the server (or waiting on the device, ZC 121).
import { Component } from "react";
import { AlertTriangle, RotateCw, Home } from "lucide-react";
import { Button, EmptyState, Page } from "../components/ui";

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    this.reset = () => this.setState({ error: null });
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep the detail for debugging; users see a plain message.
    if (typeof console !== "undefined") console.error("Screen crashed", error, info?.componentStack);
  }

  render() {
    if (this.state.error) return this.props.fallback({ reset: this.reset });
    return this.props.children;
  }
}

/** Inside the app: one screen failed; navigation still works. */
export function ScreenCrashed({ onRetry, onHome }) {
  return (
    <Page size="narrow">
      <div role="alert">
        <EmptyState
          icon={<AlertTriangle size={26} />}
          title="This screen couldn't load"
          description="Something went wrong showing it. Your shifts are safe."
          action={
            <div style={{ display: "flex", gap: "var(--zc-space-2)", flexWrap: "wrap", justifyContent: "center" }}>
              <Button onClick={onRetry} iconLeft={<RotateCw size={18} aria-hidden="true" />}>Try again</Button>
              {onHome && <Button variant="outline" onClick={onHome} iconLeft={<Home size={18} aria-hidden="true" />}>Go to Home</Button>}
            </div>
          }
        />
      </div>
    </Page>
  );
}

/** The whole app failed to draw. */
export function AppCrashed() {
  return (
    <div role="alert" style={{ minHeight: "100svh", display: "grid", placeItems: "center", background: "var(--zc-color-bg)" }}>
      <EmptyState
        icon={<AlertTriangle size={26} />}
        title="Something went wrong"
        description="Zero Contract hit a problem it couldn't recover from. Your shifts are safe. Reload to carry on."
        action={<Button onClick={() => window.location.reload()} iconLeft={<RotateCw size={18} aria-hidden="true" />}>Reload</Button>}
      />
    </div>
  );
}
