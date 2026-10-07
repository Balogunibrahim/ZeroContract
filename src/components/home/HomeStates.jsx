// Home states (ZC 041): loading, couldn't load, couldn't refresh, no shifts
// yet and nothing planned. Each one says what to do next.
import { Plus, WifiOff, RefreshCw, CalendarPlus, History } from "lucide-react";
import { Stack, Cluster, Grid, Card, Button, Skeleton } from "../ui";

/** While the first load runs: the Home layout in outline, plus Add shift. */
export function HomeLoading({ onAddShift }) {
  return (
    <Stack gap={6}>
      <div aria-busy="true">
        <p role="status" className="zc-sr-only">Loading your shifts</p>
        <Card variant="hero" aria-hidden="true">
          <Stack gap={4}>
            <Skeleton variant="text" width="30%" className="zc-skeleton--on-hero" />
            <Skeleton height={44} width="75%" className="zc-skeleton--on-hero" />
            <Skeleton variant="text" width="45%" className="zc-skeleton--on-hero" />
            <Skeleton height={28} width="40%" className="zc-skeleton--on-hero" />
          </Stack>
        </Card>
      </div>
      <Button block size="lg" raised iconLeft={<Plus size={20} aria-hidden="true" />} onClick={onAddShift}>
        Add shift
      </Button>
      <Card aria-hidden="true">
        <Grid cols={3} gap={3}>
          {[0, 1, 2].map((i) => (
            <Stack gap={2} key={i}>
              <Skeleton variant="text" width="70%" />
              <Skeleton height={24} width="85%" />
            </Stack>
          ))}
        </Grid>
      </Card>
    </Stack>
  );
}

/** The first load failed, so there's nothing to show yet. */
export function HomeLoadError({ offline, retrying, onRetry, onAddShift }) {
  return (
    <Card as="section" aria-labelledby="home-error-title" role="alert">
      <Stack gap={4}>
        <span className="zc-state-icon zc-state-icon--warning" aria-hidden="true"><WifiOff size={22} /></span>
        <Stack gap={2}>
          <h2 className="zc-h2" id="home-error-title">Couldn't load your shifts</h2>
          <p className="zc-text-muted" style={{ margin: 0 }}>
            {offline
              ? "You're offline. Connect to the internet, then try again."
              : "Something went wrong while loading. Your shifts are safe; try again in a moment."}
          </p>
        </Stack>
        <Button block size="lg" loading={retrying} iconLeft={<RefreshCw size={18} aria-hidden="true" />} onClick={onRetry}>
          {retrying ? "Trying again" : "Try again"}
        </Button>
        {offline && onAddShift && (
          <Stack gap={2}>
            <Button block variant="outline" iconLeft={<Plus size={18} aria-hidden="true" />} onClick={onAddShift}>
              Add a shift offline
            </Button>
            <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)", textAlign: "center" }}>
              It's saved on this device and uploads when you're back online.
            </p>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

/** A refresh failed after a good load: the figures shown may be out of date. */
export function HomeRefreshError({ retrying, onRetry }) {
  return (
    <Card variant="warning" padding="compact" role="status">
      <Cluster justify="space-between" gap={3}>
        <p style={{ margin: 0, flex: "1 1 12rem" }}>
          <strong>Couldn't refresh your shifts.</strong> Showing what was last loaded.
        </p>
        <Button size="sm" variant="secondary" loading={retrying} onClick={onRetry}>
          {retrying ? "Refreshing" : "Try again"}
        </Button>
      </Cluster>
    </Card>
  );
}

/** No shifts recorded at all. */
export function HomeFirstShift({ onAddShift }) {
  return (
    <Card variant="tint" as="section" aria-labelledby="home-first-title">
      <Stack gap={4}>
        <span className="zc-state-icon" aria-hidden="true"><CalendarPlus size={22} /></span>
        <Stack gap={2}>
          <h2 className="zc-h2" id="home-first-title">Add your first shift</h2>
          <p className="zc-text-muted" style={{ margin: 0 }}>
            Log a shift you've worked or one coming up. Home will show your next shift, what you've earned this week and anything still unpaid.
          </p>
        </Stack>
        <Button block size="lg" raised iconLeft={<Plus size={20} aria-hidden="true" />} onClick={onAddShift}>
          Add a shift
        </Button>
      </Stack>
    </Card>
  );
}

/** Shifts recorded, but none coming up. */
export function HomeNothingPlanned({ onAddShift, onSeePast }) {
  return (
    <Card variant="tint" as="section" aria-labelledby="home-next-title">
      <Stack gap={4}>
        <Stack gap={2}>
          <p className="zc-eyebrow">Next shift</p>
          <h2 className="zc-h2" id="home-next-title">No shifts planned</h2>
          <p className="zc-text-muted" style={{ margin: 0 }}>Add your next shift to see when you're working and what you'll earn.</p>
        </Stack>
        <Stack gap={2}>
          <Button block size="lg" raised iconLeft={<Plus size={20} aria-hidden="true" />} onClick={onAddShift}>
            Add your next shift
          </Button>
          <Button block variant="tertiary" iconLeft={<History size={18} aria-hidden="true" />} onClick={onSeePast}>
            See past shifts
          </Button>
        </Stack>
      </Stack>
    </Card>
  );
}
