// A light tap of feedback when something the user did has worked: a shift
// saved, marked paid, deleted or undone. The phone's own settings (system
// haptics off, Low Power Mode) still apply. Never throws: feedback is extra.
import * as Haptics from "expo-haptics";

export function success(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
}

/** A change that removes something (delete). */
export function warning(): void {
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

/** A small change of choice (undo, a paid toggle). */
export function tap(): void {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
}
