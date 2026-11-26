import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { colors, type ColorScheme, type SemanticColors } from "./tokens";

type Theme = { scheme: ColorScheme; colors: SemanticColors };

const ThemeContext = createContext<Theme>({ scheme: "light", colors: colors.light });

/**
 * Follows the device appearance, as the web app's "system" setting does.
 * The saved light/dark/system preference from the profile is wired in with
 * the Profile screen (Phase 5).
 */
export function ThemeProvider({ children, scheme: forced }: { children: ReactNode; scheme?: ColorScheme }) {
  const system = useColorScheme();
  const scheme: ColorScheme = forced ?? (system === "dark" ? "dark" : "light");
  const value = useMemo(() => ({ scheme, colors: colors[scheme] }), [scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}
