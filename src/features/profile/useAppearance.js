// Theme and display currency from the profile's preferences (ZC 010: moved
// from App.jsx). "system" follows the device's light or dark setting.
import { useEffect } from "react";
import { applyTheme, setCurrency } from "../../theme";

export function useAppearance(profile) {
  const themePref = profile?.settings?.theme || "system";
  // Module level display setting read by the money formatters; set before
  // this render's children format any amounts.
  setCurrency(profile?.settings?.currency || "GBP");
  useEffect(() => {
    applyTheme(themePref);
    if (themePref === "system" && window.matchMedia) {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onChange = () => applyTheme("system");
      mq.addEventListener?.("change", onChange);
      return () => mq.removeEventListener?.("change", onChange);
    }
  }, [themePref]);
}
