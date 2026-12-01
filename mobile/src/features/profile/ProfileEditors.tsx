// Profile editors (web src/tabs/ProfileTab.jsx ProfileEditor and
// PrefsEditor). Same fields and the same saved shape: plain columns plus a
// settings patch of only the changed keys, merged on the server.
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText, Button, ChipGroup, Eyebrow, Input, MoneyInput, Sheet } from "@/components/ui";
import type { Profile } from "@/data/DataProvider";
import { fonts, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

const num = (v: string) => parseFloat(v) || 0;

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={styles.group}>
      <AppText variant="small" style={styles.legend} importantForAccessibility="no" accessibilityElementsHidden>{label}</AppText>
      <ChipGroup label={label} value={value} options={options.map((o) => ({ id: o.value, label: o.label }))} onChange={onChange} />
    </View>
  );
}

function EditorSheet({ title, error, saving, onSave, onClose, children }: { title: string; error: string; saving: boolean; onSave: () => void; onClose: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Sheet
      open
      onClose={() => !saving && onClose()}
      title={title}
      footer={
        <View style={styles.footer}>
          {error ? <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
          <Button block size="lg" loading={saving} onPress={onSave}>Save</Button>
        </View>
      }
    >
      <View style={styles.form}>{children}</View>
    </Sheet>
  );
}

/** Runs a save and closes on success, or shows the message. */
function useSave(onSubmit: () => Promise<string | null>, onClose: () => void) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setSaving(true);
    setError("");
    const err = await onSubmit();
    setSaving(false);
    if (err) setError("Couldn't save your changes. Check your connection and try again.");
    else onClose();
  };
  return { saving, error, run };
}

export function DetailsEditor({ profile, onSave, onClose }: { profile: Profile | null; onSave: (u: Record<string, unknown>) => Promise<string | null>; onClose: () => void }) {
  const [firstName, setFirstName] = useState(String(profile?.first_name ?? ""));
  const [lastName, setLastName] = useState(String(profile?.last_name ?? ""));
  const [profession, setProfession] = useState(String(profile?.profession ?? ""));
  const { saving, error, run } = useSave(
    () => onSave({ first_name: firstName.trim(), last_name: lastName.trim(), profession: profession.trim() }),
    onClose,
  );
  return (
    <EditorSheet title="Edit profile" error={error} saving={saving} onSave={run} onClose={onClose}>
      <Input label="First name" value={firstName} onChangeText={setFirstName} autoCapitalize="words" autoComplete="given-name" maxLength={100} />
      <Input label="Last name" optional value={lastName} onChangeText={setLastName} autoCapitalize="words" autoComplete="family-name" maxLength={100} />
      <Input label="Profession" optional value={profession} onChangeText={setProfession} autoCapitalize="sentences" maxLength={100} />
    </EditorSheet>
  );
}

type Prefs = {
  currency: "GBP" | "EUR" | "USD";
  weekStart: "Mon" | "Sun";
  theme: "system" | "light" | "dark";
  taxRegion: "rest_of_uk" | "scotland" | "skip";
  taxCode: string;
  employment: "employed" | "self_employed";
  studentLoan: "none" | "plan1" | "plan2" | "plan4" | "plan5" | "postgrad";
  pensionPct: string;
  otherIncome: string;
};

export function initialPrefs(profile: Profile | null): Prefs {
  const s = (profile?.settings ?? {}) as Record<string, unknown>;
  return {
    currency: (s.currency as Prefs["currency"]) || "GBP",
    weekStart: (s.weekStart as Prefs["weekStart"]) || "Mon",
    theme: (s.theme as Prefs["theme"]) || "system",
    taxRegion: (profile?.tax_region as Prefs["taxRegion"]) || "rest_of_uk",
    taxCode: typeof s.taxCode === "string" ? s.taxCode : "",
    employment: (s.employment as Prefs["employment"]) || "employed",
    studentLoan: (s.studentLoan as Prefs["studentLoan"]) || "none",
    pensionPct: s.pensionPct != null ? String(s.pensionPct) : "",
    otherIncome: String(profile?.other_income ?? "0"),
  };
}

export function PrefsEditor({ profile, onSave, onClose }: { profile: Profile | null; onSave: (u: Record<string, unknown>) => Promise<string | null>; onClose: () => void }) {
  const [v, setV] = useState<Prefs>(() => initialPrefs(profile));
  const set = (patch: Partial<Prefs>) => setV((p) => ({ ...p, ...patch }));
  const { saving, error, run } = useSave(() => onSave({ settingsPatch: { currency: v.currency, weekStart: v.weekStart, theme: v.theme } }), onClose);
  return (
    <EditorSheet title="Preferences" error={error} saving={saving} onSave={run} onClose={onClose}>
      <Choice label="Currency" value={v.currency} onChange={(currency) => set({ currency })} options={[{ value: "GBP", label: "£ GBP" }, { value: "EUR", label: "€ EUR" }, { value: "USD", label: "$ USD" }]} />
      <Choice label="Week starts on" value={v.weekStart} onChange={(weekStart) => set({ weekStart })} options={[{ value: "Mon", label: "Monday" }, { value: "Sun", label: "Sunday" }]} />
      <Choice label="Theme" value={v.theme} onChange={(theme) => set({ theme })} options={[{ value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
    </EditorSheet>
  );
}

/** Tax details: these change every tax and take home estimate on Money. */
export function TaxEditor({ profile, onSave, onClose }: { profile: Profile | null; onSave: (u: Record<string, unknown>) => Promise<string | null>; onClose: () => void }) {
  const [v, setV] = useState<Prefs>(() => initialPrefs(profile));
  const set = (patch: Partial<Prefs>) => setV((p) => ({ ...p, ...patch }));
  const { saving, error, run } = useSave(
    () =>
      onSave({
        tax_region: v.taxRegion,
        other_income: num(v.otherIncome),
        settingsPatch: { taxCode: v.taxCode.trim(), employment: v.employment, studentLoan: v.studentLoan, pensionPct: num(v.pensionPct) },
      }),
    onClose,
  );
  return (
    <EditorSheet title="Tax details" error={error} saving={saving} onSave={run} onClose={onClose}>
      <Eyebrow>Used for your tax and take home estimates</Eyebrow>
      <Choice
        label="Tax region"
        value={v.taxRegion}
        onChange={(taxRegion) => set({ taxRegion })}
        options={[{ value: "rest_of_uk", label: "England, Wales or NI" }, { value: "scotland", label: "Scotland" }, { value: "skip", label: "Prefer not to say" }]}
      />
      <Input label="Tax code (from your payslip)" optional value={v.taxCode} onChangeText={(t) => set({ taxCode: t.toUpperCase() })} placeholder="e.g. 1257L" autoCapitalize="characters" autoCorrect={false} maxLength={12} />
      <Choice label="Employment" value={v.employment} onChange={(employment) => set({ employment })} options={[{ value: "employed", label: "Employed (PAYE)" }, { value: "self_employed", label: "Self employed" }]} />
      <Choice
        label="Student loan"
        value={v.studentLoan}
        onChange={(studentLoan) => set({ studentLoan })}
        options={[
          { value: "none", label: "None" },
          { value: "plan1", label: "Plan 1" },
          { value: "plan2", label: "Plan 2" },
          { value: "plan4", label: "Plan 4 (Scotland)" },
          { value: "plan5", label: "Plan 5" },
          { value: "postgrad", label: "Postgraduate" },
        ]}
      />
      <Input label="Pension contribution (%)" optional value={v.pensionPct} onChangeText={(t) => set({ pensionPct: t })} placeholder="e.g. 5" keyboardType="decimal-pad" />
      <MoneyInput label="Other annual income" optional value={v.otherIncome} onChangeText={(t) => set({ otherIncome: t })} />
    </EditorSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[5], paddingBottom: space[2] },
  group: { gap: space[2] },
  legend: { fontFamily: fonts.bodySemibold },
  footer: { gap: space[3] },
});
