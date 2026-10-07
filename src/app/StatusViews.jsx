// Small full screen and banner states used by the app shell (ZC 010: moved
// from App.jsx).
import { WifiOff } from "lucide-react";
import { LoadingScreen, Button, EmptyState, Page, Spinner as UiSpinner } from "../components/ui";

export function Spinner() {
  return <LoadingScreen label="Loading your ledger" />;
}

/**
 * Loading or load error for screens other than Home (which has its own,
 * ZC 041), shown inside the app so navigation stays available.
 */
export function ScreenStatus({ status, offline, retrying, onRetry }) {
  if (status === "loading") {
    return (
      <Page size="narrow">
        <div className="zc-delayed-in" style={{ display: "grid", placeItems: "center", minHeight: "40svh" }}>
          <UiSpinner size={36} label="Loading your shifts" />
        </div>
      </Page>
    );
  }
  return (
    <Page size="narrow">
      <div role="alert">
        <EmptyState
          icon={<WifiOff size={26} />}
          title="Couldn't load your data"
          description={offline ? "You're offline. Connect to the internet, then try again." : "Something went wrong while loading. Try again in a moment."}
          action={<Button loading={retrying} onClick={onRetry}>{retrying ? "Trying again" : "Try again"}</Button>}
        />
      </div>
    </Page>
  );
}

export function OfflineBanner() {
  return (
    <div role="status" style={{ background: "var(--zc-color-warning-bg)", color: "var(--zc-color-warning)", padding: "var(--zc-space-3) var(--zc-space-4)", textAlign: "center", fontSize: "var(--zc-text-small)", fontWeight: 600 }}>
      No internet connection. New shifts are saved on this device and upload when you're back online.
    </div>
  );
}
