// Zero context on the server (ZC 091). The client sends a small typed
// summary (src/lib/zeroContext.js). The server keeps only the expected
// fields, with the expected types and sizes, so a modified client can't push
// large dumps, free text or instructions into the prompt.

// deno-lint-ignore no-explicit-any
type Any = any;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const str = (v: unknown, max = 60): string | null => (typeof v === "string" && v.trim() ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : null);
const date = (v: unknown): string | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const time = (v: unknown): string | null => (typeof v === "string" && /^\d{2}:\d{2}$/.test(v) ? v : null);
const bool = (v: unknown): boolean => v === true;
const obj = (v: unknown): Any => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const list = (v: unknown, max: number): Any[] => (Array.isArray(v) ? v.slice(0, max) : []);
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | null => (options.includes(v as T) ? (v as T) : null);

const STATUSES = ["paid", "today", "upcoming", "overdue", "unpaid"] as const;
const RESULTS = ["matched", "partial", "difference", "unverifiable"] as const;
const REGIONS = ["SCOTLAND", "ENGLAND", "WALES", "NORTHERN_IRELAND"] as const;
const FREQUENCIES = ["WEEKLY", "FORTNIGHTLY", "FOUR_WEEKLY", "MONTHLY", "ANNUAL"] as const;
const PLANS = ["PLAN_1", "PLAN_2", "PLAN_4", "PLAN_5"] as const;
const BASES = ["basic", "payslip_based", "no_tax_settings"] as const;
const TAX_CODE = /^[A-Z0-9]{1,10}$/;

function shift(v: unknown) {
  const s = obj(v);
  return {
    date: date(s.date), start: time(s.start), end: time(s.end), employer: str(s.employer),
    hours: num(s.hours), rate: num(s.rate), gross: num(s.gross), travel: num(s.travel),
    payday: date(s.payday), status: oneOf(s.status, STATUSES),
  };
}

export function sanitizeZeroContext(input: unknown) {
  const c = obj(input);
  const p = obj(c.profile);
  const e = obj(c.earningsSummary);
  const w = obj(e.thisWeek);
  const m = obj(e.thisMonth);
  const a = obj(e.allTime);
  const t = c.earningsSummary?.taxYear ? obj(e.taxYear) : null;
  const u = obj(c.unpaidMoney);
  const tr = obj(c.travelSummary);
  return {
    version: num(c.version),
    today: date(c.today),
    profile: {
      firstName: str(p.firstName, 40),
      taxRegion: str(p.taxRegion, 40),
      taxCode: str(p.taxCode, 10),
      studentLoan: str(p.studentLoan, 20),
      pensionPercent: num(p.pensionPercent),
      hasOtherIncome: bool(p.hasOtherIncome),
      weekStart: oneOf(p.weekStart, ["Mon", "Sun"] as const) || "Mon",
      currency: "GBP",
    },
    upcomingShifts: list(c.upcomingShifts, 5).map(shift),
    recentShifts: list(c.recentShifts, 5).map(shift),
    earningsSummary: {
      thisWeek: { earned: num(w.earned), hoursWorked: num(w.hoursWorked), scheduled: num(w.scheduled), scheduledShifts: num(w.scheduledShifts) },
      thisMonth: { earned: num(m.earned), expected: num(m.expected), unpaid: num(m.unpaid), paid: num(m.paid), hoursWorked: num(m.hoursWorked), realHourlyRate: num(m.realHourlyRate) },
      allTime: { earned: num(a.earned), upcoming: num(a.upcoming), shifts: num(a.shifts) },
      taxYear: t
        ? {
            year: str(t.year, 7), from: date(t.from), to: date(t.to), gross: num(t.gross),
            estimatedIncomeTax: num(t.estimatedIncomeTax), estimatedNationalInsurance: num(t.estimatedNationalInsurance),
            estimatedTakeHome: num(t.estimatedTakeHome), effectiveRatePercent: num(t.effectiveRatePercent), shifts: num(t.shifts),
            isEstimate: true,
          }
        : null,
    },
    unpaidMoney: {
      total: num(u.total), shifts: num(u.shifts), overdueTotal: num(u.overdueTotal), overdueShifts: num(u.overdueShifts),
      oldestDate: date(u.oldestDate), nextPayday: date(u.nextPayday),
      byEmployer: list(u.byEmployer, 3).map((x) => ({ employer: str(obj(x).employer), amount: num(obj(x).amount), shifts: num(obj(x).shifts) })),
    },
    travelSummary: {
      thisMonth: num(tr.thisMonth),
      shareOfEarnedPercent: num(tr.shareOfEarnedPercent),
      employers: list(tr.employers, 4).map((x) => ({ employer: str(obj(x).employer), realHourlyRate: num(obj(x).realHourlyRate), shifts: num(obj(x).shifts) })),
    },
    // ZC 160: per employer tax settings and basic estimate (src/lib/zeroContext.js).
    employerTax: list(c.employerTax, 4).map((x) => {
      const e = obj(x);
      const est = obj(e.estimate);
      const code = typeof e.taxCode === "string" && TAX_CODE.test(e.taxCode) ? e.taxCode : null;
      const ni = typeof e.niCategory === "string" && /^[A-Z]$/.test(e.niCategory) ? e.niCategory : null;
      return {
        employer: str(e.employer), hasTaxSettings: bool(e.hasTaxSettings), taxCode: code,
        region: oneOf(e.region, REGIONS), payFrequency: oneOf(e.payFrequency, FREQUENCIES), niCategory: ni,
        studentLoanPlan: oneOf(e.studentLoanPlan, PLANS), postgraduateLoan: e.postgraduateLoan === true ? true : e.postgraduateLoan === false ? false : null,
        estimate: {
          gross: num(est.gross), incomeTax: num(est.incomeTax), nationalInsurance: num(est.nationalInsurance),
          studentLoan: num(est.studentLoan), postgraduateLoan: num(est.postgraduateLoan), takeHome: num(est.takeHome),
          basis: oneOf(est.basis, BASES),
        },
      };
    }),
    payslipIssues: list(c.payslipIssues, 1).map((x) => {
      const i = obj(x);
      return {
        result: oneOf(i.result, RESULTS), period: str(i.period), recordedGross: num(i.recordedGross), payslipGross: num(i.payslipGross),
        grossDifference: num(i.grossDifference), hoursDifference: num(i.hoursDifference), checkedOn: date(i.checkedOn),
      };
    }),
  };
}
