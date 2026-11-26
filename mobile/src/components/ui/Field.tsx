import { useId, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { AlertCircle, AlertTriangle, ChevronDown, Eye, EyeOff } from "lucide-react-native";
import { control, fonts, fontSize, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { useAnnounce } from "@/theme/announce";
import { AppText } from "../AppText";
import { Sheet } from "./Overlay";
import { ListRow } from "./ListRow";

/** What a ref to a text input points at (use with inputRef to move focus). */
export type TextInputHandle = ComponentRef<typeof TextInput>;

type FieldMessages = {
  label: string;
  hint?: string;
  /** Blocks the action (red). */
  error?: string;
  /** Advisory, never blocks (amber). Hidden while there is an error. */
  warning?: string;
  optional?: boolean;
};

/** Label, control, then error, warning and hint: every control has a visible label. */
export function Field({ label, hint, error, warning, optional, nativeID, children }: FieldMessages & { nativeID: string; children: ReactNode }) {
  const { colors } = useTheme();
  useAnnounce(error ? `${label}: ${error}` : warning ? `${label}: ${warning}` : null);
  return (
    <View style={styles.field}>
      <AppText nativeID={nativeID} style={[styles.label, { color: colors.text }]}>
        {label}
        {optional ? <AppText muted style={styles.optional}> (optional)</AppText> : null}
      </AppText>
      {children}
      {error ? (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <AlertCircle size={14} color={colors.danger} />
          <AppText style={[styles.messageText, { color: colors.danger }]}>{error}</AppText>
        </View>
      ) : null}
      {!error && warning ? (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <AlertTriangle size={14} color={colors.warning} />
          <AppText style={[styles.messageText, { color: colors.warning }]}>{warning}</AppText>
        </View>
      ) : null}
      {hint ? <AppText variant="micro" muted>{hint}</AppText> : null}
    </View>
  );
}

type InputProps = FieldMessages & Omit<TextInputProps, "style"> & { prefix?: string; trailing?: ReactNode; inputRef?: Ref<TextInputHandle> };

/** Text input. `prefix` shows a fixed symbol such as "£". 16pt text, 52pt tall. */
export function Input({ label, hint, error, warning, optional, prefix, trailing, inputRef, editable = true, multiline, onFocus, onBlur, ...rest }: InputProps) {
  const { colors } = useTheme();
  const id = `field-${useId().replace(/:/g, "")}`;
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.danger : focused ? colors.focus : colors.borderStrong;
  const a11yLabel = [label, error && `Error: ${error}`, !error && warning, hint].filter(Boolean).join(". ");
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} nativeID={id}>
      <View
        style={[
          styles.inputWrap,
          multiline && styles.multiline,
          { borderColor, backgroundColor: editable ? colors.surface : colors.surfaceSunken },
          focused && { shadowColor: colors.focus, shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 0 } },
        ]}
      >
        {prefix ? <AppText muted style={styles.prefix}>{prefix}</AppText> : null}
        <TextInput
          ref={inputRef}
          accessibilityLabel={a11yLabel}
          accessibilityState={{ disabled: !editable }}
          editable={editable}
          multiline={multiline}
          placeholderTextColor={colors.textMuted}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[styles.input, multiline && styles.inputMultiline, { color: editable ? colors.text : colors.textMuted }]}
          {...rest}
        />
        {trailing}
      </View>
    </Field>
  );
}

/** Password input with a show/hide button, like the web PasswordInput. */
export function PasswordInput(props: Omit<InputProps, "secureTextEntry" | "trailing">) {
  const { colors } = useTheme();
  const [shown, setShown] = useState(false);
  return (
    <Input
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      {...props}
      secureTextEntry={!shown}
      trailing={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shown ? "Hide password" : "Show password"}
          onPress={() => setShown((v) => !v)}
          hitSlop={8}
          style={styles.reveal}
        >
          {shown ? <EyeOff size={20} color={colors.textMuted} /> : <Eye size={20} color={colors.textMuted} />}
        </Pressable>
      }
    />
  );
}

/** Money input: decimal keypad, £ prefix. */
export function MoneyInput({ prefix = "£", ...rest }: InputProps) {
  return <Input keyboardType="decimal-pad" inputMode="decimal" autoComplete="off" prefix={prefix} {...rest} />;
}

export function Textarea(props: InputProps) {
  return <Input multiline textAlignVertical="top" {...props} />;
}

export type SelectOption<T extends string> = { value: T; label: string; description?: string };

/** A select that opens a bottom sheet of options (native replacement for <select>). */
export function Select<T extends string>({
  label,
  hint,
  error,
  warning,
  optional,
  value,
  options,
  onChange,
  placeholder = "Choose",
}: FieldMessages & { value: T | null; options: SelectOption<T>[]; onChange: (value: T) => void; placeholder?: string }) {
  const { colors } = useTheme();
  const id = `field-${useId().replace(/:/g, "")}`;
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} nativeID={id}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? "not chosen"}`}
        accessibilityHint="Opens a list of options"
        onPress={() => setOpen(true)}
        style={[styles.inputWrap, { borderColor: error ? colors.danger : colors.borderStrong, backgroundColor: colors.surface }]}
      >
        <AppText style={[styles.input, styles.selectText, !current && { color: colors.textMuted }]}>{current?.label ?? placeholder}</AppText>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View>
          {options.map((o) => (
            <ListRow
              key={o.value}
              title={o.label}
              description={o.description}
              selected={o.value === value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>
    </Field>
  );
}

const styles = StyleSheet.create({
  field: { gap: space[2], minWidth: 0 },
  label: { fontFamily: fonts.bodyMedium, fontSize: fontSize.small, lineHeight: fontSize.small * 1.4 },
  optional: { fontFamily: fonts.body, fontSize: fontSize.small },
  message: { flexDirection: "row", gap: space[1], alignItems: "flex-start" },
  messageText: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: fontSize.micro, lineHeight: fontSize.micro * 1.4 },
  inputWrap: {
    minHeight: control.input,
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space[4],
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  multiline: { minHeight: 96, alignItems: "flex-start", paddingVertical: space[3] },
  prefix: { fontSize: fontSize.body },
  input: { flex: 1, minHeight: control.input - 2, fontFamily: fonts.body, fontSize: fontSize.body },
  inputMultiline: { minHeight: 72, paddingTop: 0 },
  selectText: { minHeight: 0, lineHeight: fontSize.body * 1.4 },
  reveal: { width: 44, height: 44, marginRight: -space[3], alignItems: "center", justifyContent: "center" },
});
