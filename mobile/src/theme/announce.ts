import { useEffect } from "react";
import { AccessibilityInfo, Platform } from "react-native";

/**
 * Speaks a message when it appears or changes. Android announces live
 * regions (accessibilityLiveRegion) itself; iOS has no live regions, so
 * VoiceOver users would otherwise never hear new errors or toasts.
 */
export function useAnnounce(message: string | false | null | undefined) {
  useEffect(() => {
    if (message && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}
