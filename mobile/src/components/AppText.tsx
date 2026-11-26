import { Text, type TextProps, type TextStyle } from "react-native";
import { fonts, fontSize, lineHeight } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useOnHero } from "@/theme/onHero";

export type TextVariant = "display" | "h1" | "h2" | "h3" | "body" | "bodyLg" | "small" | "micro" | "label";

const variants: Record<TextVariant, TextStyle> = {
  display: { fontFamily: fonts.displayBold, fontSize: fontSize.display, lineHeight: fontSize.display * lineHeight.tight, letterSpacing: -0.72 },
  h1: { fontFamily: fonts.displayBold, fontSize: fontSize.h1, lineHeight: fontSize.h1 * lineHeight.tight, letterSpacing: -0.56 },
  h2: { fontFamily: fonts.displaySemibold, fontSize: fontSize.h2, lineHeight: fontSize.h2 * lineHeight.snug },
  h3: { fontFamily: fonts.displaySemibold, fontSize: fontSize.h3, lineHeight: fontSize.h3 * lineHeight.snug },
  bodyLg: { fontFamily: fonts.body, fontSize: fontSize.bodyLg, lineHeight: fontSize.bodyLg * lineHeight.body },
  body: { fontFamily: fonts.body, fontSize: fontSize.body, lineHeight: fontSize.body * lineHeight.body },
  small: { fontFamily: fonts.body, fontSize: fontSize.small, lineHeight: fontSize.small * lineHeight.body },
  micro: { fontFamily: fonts.body, fontSize: fontSize.micro, lineHeight: fontSize.micro * lineHeight.body },
  label: { fontFamily: fonts.bodySemibold, fontSize: fontSize.micro, lineHeight: fontSize.micro * lineHeight.body, letterSpacing: 0.72, textTransform: "uppercase" },
};

export function AppText({ variant = "body", muted = false, style, ...rest }: TextProps & { variant?: TextVariant; muted?: boolean }) {
  const { colors } = useTheme();
  const hero = useOnHero();
  const color = hero ? (muted ? colors.onHeroMuted : colors.onHero) : muted ? colors.textMuted : colors.text;
  return <Text {...rest} style={[variants[variant], { color }, style]} />;
}
