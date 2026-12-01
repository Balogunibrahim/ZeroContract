// First run setup (new in the app). A new account lands on empty screens,
// so three short steps get the figures right from the first shift:
//   1. Your main employer and hourly rate (saved like any employer)
//   2. Tax details that most change take home (region, student loan)
//   3. Add your first shift
// Every step can be skipped. Finishing or skipping saves settings.onboarded,
// a plain preference the server merges like any other setting.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Briefcase, Landmark, Plus } from "lucide-react-native";
import { AppText, Button, ChipGroup, Input, MoneyInput, Sheet } from "@/components/ui";
import type { Employer, Profile } from "@/data/DataProvider";
import { newId, parseMoney } from "@/shared";
import { fonts, radius, space } from "@/theme/tokens";
import { useTheme } from "@/theme/ThemeProvider";

type Region = "rest_of_uk" | "scotland" | "skip";
type Loan = "none" | "plan1" | "plan2" | "plan4" | "plan5" | "postgrad";

/** Show setup to a brand new account only, once. */
export function needsOnboarding(profile: Profile | null, shiftCount: number, employerCount: number): boolean {
  return !!profile && !profile.settings?.onboarded && shiftCount === 0 && employerCount === 0;
}

export function Onboarding({
  profile,
  addEmployer,
  saveProfile,
  onAddShift,
  onClose,
}: {
  profile: Profile | null;
  addEmployer: (e: Employer) => Promise<string | null>;
  saveProfile: (u: Record<string, unknown>) => Promise<string | null>;
  onAddShift: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [rate, setRate] = useState("");
  const [region, setRegion] = useState<Region>((profile?.tax_region as Region) || "rest_of_uk");
  const [loan, setLoan] = useState<Loan>(((profile?.settings as Record<string, unknown> | undefined)?.studentLoan as Loan) || "none");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const finish = async (then?: () => void) => {
    setBusy(true);
    await saveProfile({ settingsPatch: { onboarded: true } }); // if this fails, setup shows again next time; nothing else is lost
    setBusy(false);
    onClose();
    then?.();
  };

  const saveEmployer = async () => {
    setError("");
    const n = name.trim();
    const r = parseMoney(rate) as number | null;
    if (!n && !rate.trim()) return setStep(2); // nothing entered: same as skip
    if (!n) return setError("Give the employer a name.");
    if (r === null) return setError("Set an hourly rate for this employer.");
    if (Number.isNaN(r) || r <= 0) return setError("Enter the rate as a number more than £0, like 12.50.");
    setBusy(true);
    const err = await addEmployer({ id: newId(), name: n, rate: r });
    setBusy(false);
    if (err) return setError("Couldn't save that employer. Check your connection and try again.");
    setStep(2);
  };

  const saveTax = async () => {
    setError("");
    setBusy(true);
    const err = await saveProfile({ tax_region: region, settingsPatch: { studentLoan: loan } });
    setBusy(false);
    if (err) return setError("Couldn't save your tax details. Check your connection and try again.");
    setStep(3);
  };

  const icon = step === 1 ? <Briefcase size={24} color={colors.accentText} /> : step === 2 ? <Landmark size={24} color={colors.accentText} /> : <Plus size={24} color={colors.accentText} />;
  const title = step === 1 ? "Who do you work for?" : step === 2 ? "Check your tax details" : "You're set up";

  const footer = (
    <View style={styles.footer}>
      {error ? <AppText variant="small" accessibilityRole="alert" style={{ color: colors.danger }}>{error}</AppText> : null}
      {step === 1 ? <Button block size="lg" loading={busy} onPress={saveEmployer}>Continue</Button> : null}
      {step === 2 ? <Button block size="lg" loading={busy} onPress={saveTax}>Continue</Button> : null}
      {step === 3 ? (
        <Button block size="lg" raised loading={busy} iconLeft={<Plus size={20} color={colors.onAccent} />} onPress={() => void finish(onAddShift)}>
          Add your first shift
        </Button>
      ) : null}
      <Button block variant="tertiary" disabled={busy} onPress={() => (step === 3 ? void finish() : step === 1 ? setStep(2) : setStep(3))}>
        {step === 3 ? "I'll do it later" : "Skip"}
      </Button>
    </View>
  );

  return (
    <Sheet open onClose={() => void finish()} title={title} description={`Step ${step} of 3`} footer={footer}>
      <View style={styles.body}>
        <View style={[styles.icon, { backgroundColor: colors.accentSoft }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {icon}
        </View>
        {step === 1 ? (
          <>
            <AppText muted>Add your main job so new shifts fill in the rate for you. You can add more employers later.</AppText>
            <Input label="Employer name" value={name} onChangeText={setName} autoCapitalize="words" placeholder="e.g. Tesco" />
            <MoneyInput label="Hourly rate" value={rate} onChangeText={setRate} placeholder="12.50" />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <AppText muted>These change your take home estimate the most. You can add your tax code and pension in Settings.</AppText>
            <View style={styles.group}>
              <AppText variant="small" style={styles.legend}>Where you pay tax</AppText>
              <ChipGroup
                label="Where you pay tax"
                value={region}
                onChange={setRegion}
                options={[{ id: "rest_of_uk", label: "England, Wales or NI" }, { id: "scotland", label: "Scotland" }, { id: "skip", label: "Prefer not to say" }]}
              />
            </View>
            <View style={styles.group}>
              <AppText variant="small" style={styles.legend}>Student loan</AppText>
              <ChipGroup
                label="Student loan"
                value={loan}
                onChange={setLoan}
                options={[
                  { id: "none", label: "None" },
                  { id: "plan1", label: "Plan 1" },
                  { id: "plan2", label: "Plan 2" },
                  { id: "plan4", label: "Plan 4 (Scotland)" },
                  { id: "plan5", label: "Plan 5" },
                  { id: "postgrad", label: "Postgraduate" },
                ]}
              />
            </View>
          </>
        ) : null}
        {step === 3 ? (
          <AppText muted>
            {"Log a shift you've worked or one coming up. Home then shows your next shift, Money shows what you've earned and what you're owed, and your take home is estimated for the tax year."}
          </AppText>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4], paddingBottom: space[2] },
  icon: { width: 48, height: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  group: { gap: space[2] },
  legend: { fontFamily: fonts.bodySemibold },
  footer: { gap: space[2] },
});
