import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { colors, type ColorScheme, type SemanticColors } from "./tokens";

type Theme = { scheme: ColorScheme; colors: SemanticColors };

const ThemeContext = createContext<Theme>({ scheme: "light", colors: colors.light });

/**
 * Follows the device appearance, as the web app's "system" setting does,
 * unless `scheme` forces light or dark. Signed in, the tabs pass the saved
 * light, dark or system preference from the profile.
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
