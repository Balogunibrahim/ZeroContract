// Date and time fields with the phone's own pickers (web DateInput and
// TimeInput). Values stay the strings the shared web code uses:
// "YYYY-MM-DD" for dates and "HH:MM" (24 hour) for times.
//
// iOS: the picker opens in place under the field (no modal on top of the
// sheet it usually sits in). Android: the system dialog.
import { useId, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerChangeEvent } from "@react-native-community/datetimepicker";
import { CalendarDays, Clock, X } from "lucide-react-native";
import { control, fonts, fontSize, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "../AppText";
import { Button, IconButton } from "./Button";
import { Field } from "./Field";

type Mode = "date" | "time";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  warning?: string;
  optional?: boolean;
  /** Shows a clear button (optional fields such as payday). */
  clearable?: boolean;
  /** Called when the picker closes, for validation on leave. */
  onBlur?: () => void;
  /** Value the picker starts on when the field is empty. */
  initial?: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** "2026-12-05" as a local Date at midday (no time zone edge cases). */
export function dateFromISO(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
}
export const isoFromDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "09:30" as a local Date on a fixed day. */
export function dateFromClock(t: string): Date | null {
  const m = /^(\d{2}):(\d{2})$/.exec(t || "");
  return m ? new Date(2000, 0, 1, Number(m[1]), Number(m[2])) : null;
}
export const clockFromDate = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Fri 5 Dec 2026", the same on every platform's Intl. */
export function dateLabel(iso: string): string {
  const d = dateFromISO(iso);
  return d ? `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "";
}

function PickerField({ mode, label, value, onChange, hint, error, warning, optional, clearable, onBlur, initial }: Props & { mode: Mode }) {
  const { colors, scheme } = useTheme();
  const id = `field-${useId().replace(/:/g, "")}`;
  const [open, setOpen] = useState(false);
  const parse = mode === "date" ? dateFromISO : dateFromClock;
  const format = mode === "date" ? isoFromDate : clockFromDate;
  const current = parse(value) ?? parse(initial ?? "") ?? (mode === "date" ? new Date() : new Date(2000, 0, 1, 9, 0));
  const shown = value ? (mode === "date" ? dateLabel(value) : value) : "";
  const Icon = mode === "date" ? CalendarDays : Clock;

  const close = () => {
    setOpen(false);
    onBlur?.();
  };
  const press = () => {
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        value: current,
        mode,
        is24Hour: true,
        onValueChange: (_e: DateTimePickerChangeEvent, d: Date) => {
          onChange(format(d));
          onBlur?.();
        },
        onDismiss: () => onBlur?.(),
      });
      return;
    }
    if (open) close();
    else setOpen(true);
  };

  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} nativeID={id}>
      <View style={[styles.wrap, { borderColor: error ? colors.danger : open ? colors.focus : colors.borderStrong, backgroundColor: colors.surface }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${shown || "not set"}${error ? `. Error: ${error}` : ""}`}
          accessibilityHint={`Opens a ${mode} picker`}
          accessibilityState={{ expanded: open }}
          onPress={press}
          style={styles.press}
        >
          <Icon size={18} color={colors.textMuted} />
          <AppText style={[styles.text, !shown && { color: colors.textMuted }]}>{shown || (mode === "date" ? "Choose a date" : "Choose a time")}</AppText>
        </Pressable>
        {clearable && value ? (
          <IconButton label={`Clear ${label.toLowerCase()}`} variant="ghost" onPress={() => onChange("")}>
            <X size={18} color={colors.textMuted} />
          </IconButton>
        ) : null}
      </View>
      {open && Platform.OS !== "android" ? (
        <View style={[styles.inline, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <DateTimePicker
            value={current}
            mode={mode}
            display={mode === "date" ? "inline" : "spinner"}
            locale="en-GB"
            themeVariant={scheme}
            accentColor={colors.accent}
            textColor={colors.text}
            testID="date-time-picker"
            style={styles.picker}
            onValueChange={(_e: DateTimePickerChangeEvent, d: Date) => {
              onChange(format(d));
              // A calendar tap is a finished choice; a time wheel keeps
              // turning, so times close with Done.
              if (mode === "date") close();
            }}
          />
          <View style={styles.done}>
            <Button variant="tertiary" size="sm" onPress={close}>Done</Button>
          </View>
        </View>
      ) : null}
    </Field>
  );
}

/** A date field: "YYYY-MM-DD", shown as "Fri 5 Dec 2026". */
export function DateInput(props: Props) {
  return <PickerField mode="date" {...props} />;
}

/** A 24 hour time field: "HH:MM". */
export function TimeInput(props: Props) {
  return <PickerField mode="time" {...props} />;
}

const styles = StyleSheet.create({
  wrap: { minHeight: control.input, borderWidth: 1, borderRadius: radius.control, flexDirection: "row", alignItems: "center", paddingRight: space[1] },
  press: { flex: 1, minHeight: control.input - 2, flexDirection: "row", alignItems: "center", gap: space[2], paddingHorizontal: space[4] },
  text: { flex: 1, fontFamily: fonts.body, fontSize: fontSize.body },
  inline: { borderWidth: 1, borderRadius: radius.control, overflow: "hidden" },
  picker: { alignSelf: "center" },
  done: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: space[2], paddingBottom: space[2] },
});
