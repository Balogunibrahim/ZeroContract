// Home states (ZC 041): loading, couldn't load, couldn't refresh, no shifts
// yet and nothing planned. Each one says what to do next.
import { Plus, WifiOff, RefreshCw, CalendarPlus, History } from "lucide-react";
import { Stack, Cluster, Grid, Card, Button, MoneyDisplay, Metric, SectionHeader } from "../ui";

/**
 * While the first load runs: the Home layout in outline, plus Add shift.
 * ZC 131: the placeholders use the real card markup with sample text made
 * invisible (.zc-skel-text), so they take exactly the space the loaded Home
 * does and nothing moves when the shifts arrive.
 */
export function HomeLoading({ onAddShift }) {
  return (
    <Stack gap={6}>
      <div aria-busy="true">
        <p role="status" className="zc-sr-only">Loading your shifts</p>
        <Card variant="hero" aria-hidden="true" className="zc-skel">
          <Stack gap={4}>
            <p className="zc-eyebrow">Next shift</p>
            <Stack gap={1}>
              <p className="zc-h3" style={{ margin: 0 }}><span className="zc-skel-text">Tomorrow · Thu 8 Oct</span></p>
              <p className="zc-display zc-num" style={{ margin: 0 }}><span className="zc-skel-text">09:00–17:00</span></p>
              <Cluster gap={2}><span className="zc-skel-text" style={{ fontWeight: 600 }}>Employer</span></Cluster>
            </Stack>
            <Cluster justify="space-between" align="flex-end" gap={4}>
              <Stack gap={1}>
                <p className="zc-eyebrow">Expected pay</p>
                <span className="zc-skel-text"><MoneyDisplay amount={100} size="lg" /></span>
                <span className="zc-text-muted" style={{ fontSize: "var(--zc-text-small)" }}><span className="zc-skel-text">Before tax · 8h</span></span>
              </Stack>
            </Cluster>
            <span className="zc-skel-block zc-skel-block--on-hero" style={{ height: "var(--zc-touch)" }} />
          </Stack>
        </Card>
      </div>
      <Button block size="lg" raised iconLeft={<Plus size={20} aria-hidden="true" />} onClick={onAddShift}>
        Add shift
      </Button>
      <section aria-hidden="true">
        <SectionHeader eyebrow="This week" title="What you've earned" />
        <Card className="zc-skel">
          <Stack gap={4}>
            <Grid cols={3} gap={3}>
              {["Earned", "Hours worked", "Real hourly rate"].map((label) => (
                <Metric key={label} label={label} value={<span className="zc-skel-text">£100.00</span>} hint={label === "Real hourly rate" ? "after travel" : undefined} />
              ))}
            </Grid>
            <p className="zc-text-muted" style={{ margin: 0, fontSize: "var(--zc-text-small)" }}><span className="zc-skel-text">Mon 5 Oct to Sun 11 Oct · before tax</span></p>
          </Stack>
        </Card>
      </section>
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

/**
 * No shifts recorded at all. This is also the first run welcome: it shows
 * while the account has no shifts and is replaced by the normal Home once
 * the first one is saved, so there is nothing to dismiss or remember.
 */
export function HomeFirstShift({ onAddShift }) {
  return (
    <Card variant="tint" as="section" aria-labelledby="home-first-title">
      <Stack gap={4}>
        <span className="zc-state-icon" aria-hidden="true"><CalendarPlus size={22} /></span>
        <Stack gap={2}>
          <p className="zc-eyebrow" style={{ margin: 0 }}>Welcome to ZeroContract</p>
          <h2 className="zc-h2" id="home-first-title">Add your first shift</h2>
          <p className="zc-text-muted" style={{ margin: 0 }}>
            ZeroContract keeps track of the shifts you work, what you've earned and what you're still owed. Log a shift you've worked or one coming up to get started.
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
