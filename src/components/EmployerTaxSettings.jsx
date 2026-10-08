// Employer tax settings (ZC 160 PR 2). One employer's tax code, region, pay
// frequency, NI category and loans, saved as a dated version: shifts from
// the "effective from" date use these settings, earlier shifts keep the
// settings that applied then. Free for everyone (needed for the basic
// estimate). Parsing and validation come from lib/finance (no second parser).
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Sheet, Button, Input, Select, DateInput } from "./ui";
import { REGION_IDS, REGIONS } from "../lib/finance/taxRegions";
import { PAY_FREQUENCIES, STUDENT_LOAN_PLANS } from "../lib/finance/paye";
import { normaliseTaxCode, taxCodeError, taxCodeRegionWarning, TAX_CODE_HINT, TAX_CODE_INVALID } from "../lib/finance/taxCode";
import { newTaxProfileDraft, taxProfileHistory, hasTaxProfile } from "../lib/finance/employerTax";
import { TAX_YEARS, DEFAULT_TAX_YEAR } from "../lib/tax";
import { taxYearFor } from "../lib/finance/dates";
import { formatTaxDate, taxSettingsLine } from "../lib/employerTaxDisplay";

const NI_CATEGORIES = Object.entries(TAX_YEARS[DEFAULT_TAX_YEAR].ni.categories);
const PLAN_LABEL = { NONE: "None", PLAN_1: "Plan 1", PLAN_2: "Plan 2", PLAN_4: "Plan 4", PLAN_5: "Plan 5" };
const FORM_ID = "zc-employer-tax-form";

/**
 * @param {object} props
 * @param {object} props.employer   { name, rate, tax? }
 * @param {string} props.today      ISO date
 * @param {(input, effectiveFrom) => Promise<{errors?, error?}>} props.onSave
 * @param {() => void} props.onClose
 */
export default function EmployerTaxSettings({ employer, today, onSave, onClose }) {
  const firstTime = !hasTaxProfile(employer);
  const draft = newTaxProfileDraft(employer, today); // onboarding defaults: Scotland, weekly, A, no loans
  const [form, setForm] = useState({ ...draft, taxCode: draft.taxCode || "" });
  // First setup covers this tax year so its shifts get an estimate; a change
  // starts today. Either can be changed.
  const [effectiveFrom, setEffectiveFrom] = useState(firstTime ? taxYearFor(today).start : today);
  const [touched, setTouched] = useState(false);
  const [moreOpen, setMoreOpen] = useState(!firstTime && (draft.niCategory !== "A" || draft.studentLoanPlan !== "NONE" || draft.postgraduateLoan));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const code = normaliseTaxCode(form.taxCode);
  const codeError = !code ? (touched ? TAX_CODE_HINT : null) : taxCodeError(code);
  const regionWarning = codeError ? null : taxCodeRegionWarning(code, form.region);
  const dateError = touched && !effectiveFrom ? "Choose the date these settings start." : null;
  const history = taxProfileHistory(employer);
  const moreSummary = [
    `NI category ${form.niCategory}`,
    form.studentLoanPlan === "NONE" ? "No student loan" : `Student loan ${PLAN_LABEL[form.studentLoanPlan]}`,
    form.postgraduateLoan ? "Postgraduate loan" : null,
  ].filter(Boolean).join(" · ");

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    setSaveError("");
    if (!code || taxCodeError(code) || !effectiveFrom) {
      document.getElementById("zc-tax-code")?.focus();
      return;
    }
    setSaving(true);
    const res = await onSave({ ...form, taxCode: code }, effectiveFrom);
    setSaving(false);
    if (res?.errors && Object.keys(res.errors).length) {
      setSaveError(res.errors.taxCode ? TAX_CODE_INVALID : "Check the highlighted settings.");
      return;
    }
    if (res?.error) { setSaveError(res.error); return; }
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={firstTime ? "Set up tax settings" : "Tax settings"}
      description={employer.name}
      className="zc-dialog--form"
      footer={
        <>
          {saveError && <p className="zc-field__error" role="alert">{saveError}</p>}
          <Button type="submit" form={FORM_ID} block size="lg" loading={saving}>Save tax settings</Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="zc-tax-form">
        <Input
          id="zc-tax-code"
          label="Tax code"
          value={form.taxCode}
          onChange={(e) => set({ taxCode: e.target.value.toUpperCase() })}
          onBlur={() => form.taxCode && setTouched(true)}
          placeholder="S1257L"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          maxLength={14}
          hint={TAX_CODE_HINT}
          error={codeError && (touched || code) ? codeError : undefined}
          warning={regionWarning || undefined}
        />
        <Select label="Tax region" value={form.region} onChange={(e) => set({ region: e.target.value })}>
          {REGION_IDS.map((id) => <option key={id} value={id}>{REGIONS[id].label}</option>)}
        </Select>
        <Select label="Pay frequency" value={form.payFrequency} onChange={(e) => set({ payFrequency: e.target.value })} hint="How often this employer pays you.">
          {Object.values(PAY_FREQUENCIES).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </Select>

        <div className="zc-disclosure">
          <button type="button" className="zc-disclosure__toggle" aria-expanded={moreOpen} aria-controls="zc-tax-more" onClick={() => setMoreOpen((o) => !o)}>
            <span>
              <span className="zc-disclosure__title">NI and student loans</span>
              <span className="zc-disclosure__summary">{moreSummary}</span>
            </span>
            <ChevronDown size={20} aria-hidden="true" className="zc-disclosure__chevron" />
          </button>
          {moreOpen && (
            <div id="zc-tax-more" className="zc-disclosure__body">
              <Select label="National Insurance category" value={form.niCategory} onChange={(e) => set({ niCategory: e.target.value })} hint="Check your payslip if you're not sure.">
                {NI_CATEGORIES.map(([letter, c]) => <option key={letter} value={letter}>{letter}: {c.label}</option>)}
              </Select>
              <Select label="Student loan" value={form.studentLoanPlan} onChange={(e) => set({ studentLoanPlan: e.target.value })}>
                {STUDENT_LOAN_PLANS.map((p) => <option key={p} value={p}>{PLAN_LABEL[p]}</option>)}
              </Select>
              <Select label="Postgraduate loan" value={form.postgraduateLoan ? "yes" : "no"} onChange={(e) => set({ postgraduateLoan: e.target.value === "yes" })}>
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </Select>
            </div>
          )}
        </div>

        <DateInput
          label="Effective from"
          value={effectiveFrom}
          onChange={(e) => setEffectiveFrom(e.target.value)}
          error={dateError || undefined}
          hint="Shifts from this date use these settings. Earlier shifts keep the settings they had."
        />

        {history.length > 0 && (
          <div className="zc-tax-history">
            <p className="zc-field__label">Saved settings</p>
            <ul>
              {history.map((v) => (
                <li key={v.effectiveFrom || "start"}>
                  <span className="zc-tax-history__date">From {formatTaxDate(v.effectiveFrom)}</span>
                  <span>{taxSettingsLine(v)}</span>
                </li>
              ))}
            </ul>
            <p className="zc-field__hint">Saving with a date already listed replaces those settings. A new date adds a change from that date.</p>
          </div>
        )}
        <p className="zc-field__hint">Estimates only. Your actual payslip may differ.</p>
      </form>
    </Sheet>
  );
}
