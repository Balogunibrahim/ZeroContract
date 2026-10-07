// Small full screen and banner states used by the app shell (ZC 010: moved
// from App.jsx).
import { WifiOff } from "lucide-react";
import { LoadingScreen, Button, EmptyState } from "../components/ui";

export function Spinner() {
  return <LoadingScreen label="Loading your ledger" />;
}

export function LoadErrorScreen({ onRetry }) {
  return (
    <div style={{ minHeight: "100svh", display: "grid", placeItems: "center", background: "var(--zc-color-bg)" }}>
      <EmptyState
        icon={<WifiOff size={26} />}
        title="Couldn't load your data"
        description="Check your internet connection and try again."
        action={<Button onClick={onRetry}>Try again</Button>}
      />
    </div>
  );
}

export function OfflineBanner() {
  return (
    <div role="status" style={{ background: "var(--zc-color-warning-bg)", color: "var(--zc-color-warning)", padding: "var(--zc-space-3) var(--zc-space-4)", textAlign: "center", fontSize: "var(--zc-text-small)", fontWeight: 600 }}>
      No internet connection. Changes will sync when you're back online.
    </div>
  );
}
