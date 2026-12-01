// Add or edit a shift (web components/AddShiftForm.jsx, fast shift entry).
// Employer, date and times come first; a returning user gets their last
// employer with its rate and times filled in. The live estimate sits beside
// the main button. Same validation and the same saved fields as the web.
//
// Not in the app yet: workplace and postcode lookup, journey estimates, and
// editing clock in and out times. Those stay as they are on a shift being
// edited, so nothing recorded on the web is lost.
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ChevronDown, ChevronUp, MoonStar } from "lucide-react-native";
import { AppText, Button, Chip, Eyebrow, Input, MoneyDisplay, MoneyInput, Sheet, Textarea } from "@/components/ui";
import {
  applyEmployer,
  formatAmount,
  formatHours,
  formFromShift,
  initialNewShift,
  normaliseForSave,
  paidHours,
  parseMoney,
  quickDates,
  realHourlyRate,
  recentEmployers,
  shiftEarnings,
  validateShift,
} from "@/shared";
import type { Employer, Shift } from "@/data/DataProvider";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

export type ShiftFormValues = {
  date: string;
  start: string;
  end: string;
  rate: string;
  payday: string;
  paid: boolean;
  notes: string;
  travelCost: string;
  employer: string;
  [key: string]: unknown;
};

type Messages = Record<string, string | undefined>;

/** Live estimate shown above the main button. */
export function ShiftEstimate({ hours, rate, travel }: { hours: number; rate: number; travel: number }) {
  if (!(rate > 0)) return <AppText variant="small" muted>Add an hourly rate to see what this shift pays.</AppText>;
  if (!(hours > 0)) return <AppText variant="small" muted>Set a start and end time to see what this shift pays.</AppText>;
  const gross = shiftEarnings(hours, rate) as number;
  const real = realHourlyRate(gross, travel, hours) as number;
  return (
    <View style={styles.estimate} accessibilityLiveRegion="polite">
      <View>
        <Eyebrow>This shift pays</Eyebrow>
        <MoneyDisplay amount={gross} size="lg" />
      </View>
      <View style={styles.estimateDetail}>
        <AppText variant="small" muted style={styles.right}>{`${formatHours(hours)} × ${formatAmount(rate)}/h · before tax`}</AppText>
        {travel > 0 ? <AppText variant="small" muted style={styles.right}>{`${formatAmount(travel)} travel · ${formatAmount(real)}/h real rate`}</AppText> : null}
      </View>
    </View>
  );
}

export function ShiftForm({
  editingShift,
  shifts,
  employers,
  today,
  saving,
  saveError,
  onSave,
  onClose,
}: {
  editingShift: Shift | null;
  shifts: Shift[];
  employers: Employer[];
  today: string;
  saving: boolean;
  saveError: string;
  onSave: (form: ShiftFormValues) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const editing = !!editingShift;
  const lastWorkAddress = useMemo(() => [...shifts].reverse().find((s) => s.workAddress)?.workAddress ?? "", [shifts]);
  const [form, setForm] = useState<ShiftFormValues>(() =>
    editing ? formFromShift(editingShift) : initialNewShift({ shifts, employers, today, lastWorkAddress }),
  );
  const touched = useRef(new Set<string>());
  const recent = useMemo(() => recentEmployers(shifts, employers, 4) as { name: string; rate: number }[], [shifts, employers]);
  const [otherOpen, setOtherOpen] = useState(() => recent.length === 0 || (!!form.employer && !recent.some((e) => e.name === form.employer)));
  const [moreOpen, setMoreOpen] = useState(editing);
  const [submitted, setSubmitted] = useState(false);
  const [left, setLeft] = useState<Set<string>>(() => new Set());

  const set = (patch: Partial<ShiftFormValues>) => {
    Object.keys(patch).forEach((k) => touched.current.add(k));
    setForm((f) => ({ ...f, ...patch }));
  };
  const chooseEmployer = (name: string) => {
    setForm((f) => applyEmployer(f, name, { shifts, employers, touched: touched.current, rateOnly: editing }));
  };

  const hours = paidHours(form) as number;
  const rateNum = parseMoney(form.rate) as number | null;
  const travelNum = parseMoney(form.travelCost) as number | null;
  const rate = rateNum && rateNum > 0 ? rateNum : 0;
  const travel = travelNum && travelNum > 0 ? travelNum : 0;
  const overnight = !!form.start && !!form.end && form.end < form.start;

  const { errors, warnings } = validateShift(form) as { errors: Messages; warnings: Messages };
  const show = (f: string) => submitted || left.has(f);
  const err = (f: string) => (show(f) ? errors[f] : undefined);
  const warn = (f: string) => (show(f) ? warnings[f] : undefined);
  const leave = (f: string) => () => setLeft((b) => (b.has(f) ? b : new Set(b).add(f)));
  const detailError = ["travelCost", "payday"].some((f) => err(f));

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(errors).length) {
      if (errors.travelCost || errors.payday) setMoreOpen(true);
      return;
    }
    onSave(normaliseForSave(form) as ShiftFormValues);
  };

  const footer = (
    <View style={styles.footer}>
      <ShiftEstimate hours={hours} rate={rate} travel={travel} />
      {submitted && Object.keys(errors).length ? (
        <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>Check the highlighted fields.</AppText>
      ) : null}
      {saveError ? <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>{saveError}</AppText> : null}
      <Button block size="lg" raised loading={saving} onPress={submit}>{editing ? "Save changes" : "Add shift"}</Button>
    </View>
  );

  return (
    <Sheet open onClose={onClose} title={editing ? "Edit shift" : "Add shift"} footer={footer}>
      <View style={styles.form}>
        <View style={styles.group}>
          <AppText variant="small" style={styles.legend}>Employer</AppText>
          {recent.length ? (
            <View style={styles.chips}>
              {recent.map((e) => (
                <Chip
                  key={e.name}
                  selected={!otherOpen && form.employer === e.name}
                  onPress={() => {
                    setOtherOpen(false);
                    chooseEmployer(e.name);
                  }}
                >
                  {e.name}
                </Chip>
              ))}
              <Chip selected={otherOpen} onPress={() => setOtherOpen(true)}>Other</Chip>
            </View>
          ) : null}
          {otherOpen ? (
            <Input
              label={recent.length ? "Employer name" : "Employer"}
              optional
              value={form.employer}
              onChangeText={(v) => set({ employer: v })}
              onEndEditing={() => chooseEmployer(form.employer.trim())}
              placeholder="Leave blank for a one off"
              autoCapitalize="words"
            />
          ) : null}
        </View>

        <View style={styles.group}>
          <Input
            label="Date"
            value={form.date}
            onChangeText={(v) => set({ date: v.trim() })}
            onBlur={leave("date")}
            error={err("date")}
            placeholder="YYYY-MM-DD"
            hint="Year, month, day, like 2026-12-05"
            keyboardType="numbers-and-punctuation"
            autoCorrect={false}
            maxLength={10}
          />
          <View style={styles.chips}>
            {(quickDates(today) as { label: string; value: string }[]).map((q) => (
              <Chip key={q.value} selected={form.date === q.value} onPress={() => set({ date: q.value })}>{q.label}</Chip>
            ))}
          </View>
        </View>

        <View style={styles.pair}>
          <View style={styles.half}>
            <Input
              label="Start"
              value={form.start}
              onChangeText={(v) => set({ start: v.trim() })}
              onBlur={leave("start")}
              error={err("start")}
              placeholder="09:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
          <View style={styles.half}>
            <Input
              label="End"
              value={form.end}
              onChangeText={(v) => set({ end: v.trim() })}
              onBlur={leave("end")}
              error={err("end")}
              warning={warn("end")}
              placeholder="17:00"
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
          </View>
        </View>
        {overnight && !err("end") ? (
          <View style={styles.inline}>
            <MoonStar size={14} color={colors.textMuted} />
            <AppText variant="small" muted>Ends the next day</AppText>
          </View>
        ) : null}

        <MoneyInput
          label="Hourly rate"
          value={form.rate}
          onChangeText={(v) => set({ rate: v })}
          onBlur={leave("rate")}
          error={err("rate")}
          warning={warn("rate")}
          placeholder="12.50"
        />

        <Button
          variant="tertiary"
          onPress={() => setMoreOpen((o) => !o)}
          iconRight={moreOpen ? <ChevronUp size={18} color={colors.accentText} /> : <ChevronDown size={18} color={colors.accentText} />}
        >
          {detailError && !moreOpen ? "More details (check these)" : "More details"}
        </Button>

        {moreOpen ? (
          <View style={styles.group}>
            <MoneyInput
              label="Travel cost"
              optional
              hint="Round trip, taken off your real hourly rate"
              value={form.travelCost === "0" ? "" : form.travelCost}
              onChangeText={(v) => set({ travelCost: v })}
              onBlur={leave("travelCost")}
              error={err("travelCost")}
              placeholder="0.00"
            />
            <Input
              label="Payday"
              optional
              value={form.payday}
              onChangeText={(v) => set({ payday: v.trim() })}
              onBlur={leave("payday")}
              error={err("payday")}
              warning={warn("payday")}
              placeholder="YYYY-MM-DD"
              keyboardType="numbers-and-punctuation"
              maxLength={10}
            />
            <View style={styles.chips}>
              <Chip selected={!form.paid} onPress={() => set({ paid: false })}>Not paid yet</Chip>
              <Chip selected={form.paid} onPress={() => set({ paid: true })}>Paid</Chip>
            </View>
            <Textarea label="Notes" optional value={form.notes} onChangeText={(v) => set({ notes: v })} maxLength={500} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[5], paddingBottom: space[2] },
  group: { gap: space[3] },
  legend: { fontFamily: fonts.bodySemibold },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  pair: { flexDirection: "row", gap: space[3] },
  half: { flex: 1 },
  inline: { flexDirection: "row", alignItems: "center", gap: space[1], marginTop: -space[3] },
  footer: { gap: space[3] },
  estimate: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", gap: space[3] },
  estimateDetail: { flex: 1, alignItems: "flex-end" },
  right: { textAlign: "right" },
});
