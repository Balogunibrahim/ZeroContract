import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { control, fonts, fontSize, heroOverlay, radius, shadow, space, touch } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "../AppText";

export type ButtonVariant = "primary" | "secondary" | "outline" | "tertiary" | "danger" | "dangerText" | "onHero";
export type ButtonSize = "sm" | "md" | "lg";

type ButtonProps = Omit<PressableProps, "children" | "style"> & {
  children: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Full width (form actions). */
  block?: boolean;
  /** Shadow for the one main action on a screen. */
  raised?: boolean;
  /** Shows a spinner and blocks presses. */
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/** Same variants and rules as the web Button: every size is at least 44pt tall. */
export function Button({
  children,
  variant = "primary",
  size = "md",
  block = false,
  raised = false,
  loading = false,
  disabled,
  iconLeft,
  iconRight,
  style,
  ...rest
}: ButtonProps) {
  const { colors } = useTheme();
  const isDisabled = !!disabled || loading;
  const look = {
    primary: { bg: colors.accent, fg: colors.onAccent, border: "transparent" },
    secondary: { bg: colors.accentSoft, fg: colors.accentText, border: "transparent" },
    outline: { bg: colors.surface, fg: colors.accentText, border: colors.border },
    tertiary: { bg: "transparent", fg: colors.accentText, border: "transparent" },
    danger: { bg: colors.dangerBg, fg: colors.danger, border: "transparent" },
    // Text only, in red: a destructive step that asks before it acts.
    dangerText: { bg: "transparent", fg: colors.danger, border: "transparent" },
    onHero: { bg: "transparent", fg: colors.onHero, border: heroOverlay.border },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        size === "lg" && styles.lg,
        size === "sm" && styles.sm,
        (variant === "tertiary" || variant === "dangerText") && styles.tertiary,
        block && styles.block,
        { backgroundColor: look.bg, borderColor: look.border },
        raised && variant === "primary" && shadow.primary,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
      {...rest}
    >
      {loading ? <ActivityIndicator size="small" color={look.fg} accessibilityElementsHidden /> : iconLeft}
      <AppText style={[styles.label, size === "lg" && styles.labelLg, size === "sm" && styles.labelSm, { color: look.fg }]}>{children}</AppText>
      {!loading && iconRight}
    </Pressable>
  );
}

type IconButtonProps = Omit<PressableProps, "children" | "style"> & {
  /** Required: the accessible name, as there is no visible text. */
  label: string;
  variant?: "default" | "ghost";
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function IconButton({ label, variant = "default", children, disabled, style, ...rest }: IconButtonProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [
        styles.icon,
        variant === "default" && { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
        pressed && !disabled && { backgroundColor: colors.accentSoft },
        disabled && styles.disabled,
        style,
      ]}
      {...rest}
    >
      <View pointerEvents="none">{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: control.height,
    paddingHorizontal: space[5],
    borderRadius: radius.control,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    alignSelf: "flex-start",
  },
  lg: { minHeight: control.heightLg, paddingHorizontal: space[6] },
  sm: { paddingHorizontal: space[4] },
  tertiary: { paddingHorizontal: space[3] },
  block: { alignSelf: "stretch" },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.92 },
  disabled: { opacity: 0.5 },
  label: { fontFamily: fonts.bodySemibold, fontSize: fontSize.body, lineHeight: fontSize.body * 1.25 },
  labelLg: { fontSize: fontSize.bodyLg, lineHeight: fontSize.bodyLg * 1.25 },
  labelSm: { fontSize: fontSize.small, lineHeight: fontSize.small * 1.25 },
  icon: { width: touch, height: touch, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
});
