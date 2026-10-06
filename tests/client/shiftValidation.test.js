// ZC 051: inline, specific shift validation.
import { describe, it, expect } from "vitest";
import { validateShift, parseMoney, firstInvalid, normaliseForSave } from "../../src/lib/shiftValidation.js";

const ok = { date: "2026-10-07", start: "09:00", end: "17:00", rate: "12.50", travelCost: "0", payday: "", notes: "", workAddress: "" };
const v = (patch) => validateShift({ ...ok, ...patch });

describe("parseMoney", () => {
  it("reads amounts the way people type them", () => {
    expect(parseMoney("12.50")).toBe(12.5);
    expect(parseMoney("£12.50")).toBe(12.5);
    expect(parseMoney("£ 12")).toBe(12);
    expect(parseMoney(" 12,50 ")).toBe(12.5);
    expect(parseMoney(".5")).toBe(0.5);
    expect(parseMoney("12.")).toBe(12);
  });
  it("blank is null, nonsense is NaN", () => {
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("   ")).toBeNull();
    expect(parseMoney(undefined)).toBeNull();
    expect(parseMoney("abc")).toBeNaN();
    expect(parseMoney("12.5.0")).toBeNaN();
    expect(parseMoney("-5")).toBeNaN();
    expect(parseMoney("1,250.00")).toBeNaN();
  });
});

describe("validateShift", () => {
  it("a normal shift is valid", () => {
    expect(v({})).toEqual({ errors: {}, warnings: {} });
  });
  it("overnight shifts are fine", () => {
    expect(v({ start: "22:00", end: "06:00" }).errors).toEqual({});
  });
  it("date", () => {
    expect(v({ date: "" }).errors.date).toBe("Choose the date of the shift.");
    expect(v({ date: "2026-02-30" }).errors.date).toMatch(/isn't valid/);
  });
  it("times", () => {
    expect(v({ start: "" }).errors.start).toBe("Enter a start time.");
    expect(v({ end: "" }).errors.end).toBe("Enter an end time.");
    expect(v({ end: "25:00" }).errors.end).toMatch(/hours and minutes/);
    expect(v({ end: "09:00" }).errors.end).toBe("End time can't be the same as the start time.");
  });
  it("very long shift is a warning, not an error", () => {
    const r = v({ start: "06:00", end: "23:00" });
    expect(r.errors).toEqual({});
    expect(r.warnings.end).toBe("That's a 17 hour shift. Check the start and end times.");
    expect(v({ start: "06:00", end: "22:00" }).warnings.end).toBeUndefined(); // exactly 16h
  });
  it("rate is required, numeric and positive", () => {
    expect(v({ rate: "" }).errors.rate).toBe("Enter the hourly rate for this shift.");
    expect(v({ rate: "twelve" }).errors.rate).toBe("Enter the rate as a number, like 12.50.");
    expect(v({ rate: "0" }).errors.rate).toBe("The hourly rate must be more than £0.");
    expect(v({ rate: "£12.50" }).errors.rate).toBeUndefined();
    expect(v({ rate: "150" }).warnings.rate).toMatch(/unusually high/);
  });
  it("travel is optional but must be a number when given", () => {
    expect(v({ travelCost: "" }).errors.travelCost).toBeUndefined();
    expect(v({ travelCost: "about a fiver" }).errors.travelCost).toMatch(/as a number/);
  });
  it("payday is optional; before the shift is a warning", () => {
    expect(v({ payday: "2026-10-01" }).warnings.payday).toBe("Payday is before the shift date. Check it's right.");
    expect(v({ payday: "2026-13-01" }).errors.payday).toMatch(/isn't a valid date/);
    expect(v({ payday: "2026-10-14" })).toEqual({ errors: {}, warnings: {} });
  });
  it("firstInvalid follows form order", () => {
    expect(firstInvalid(v({ rate: "", end: "09:00", payday: "x" }).errors)).toBe("end");
    expect(firstInvalid({})).toBeNull();
  });
});

describe("normaliseForSave", () => {
  it("stores clean numbers so £12.50 isn't saved as 0", () => {
    const f = normaliseForSave({ ...ok, rate: "£12.50", travelCost: "", notes: "  hi  ", workAddress: " Tesco " });
    expect(f).toMatchObject({ rate: "12.5", travelCost: "0", notes: "hi", workAddress: "Tesco" });
    expect(parseFloat(f.rate)).toBe(12.5);
  });
  it("leaves everything else alone", () => {
    expect(normaliseForSave({ ...ok, paid: true, employer: "Asda" })).toMatchObject({ paid: true, employer: "Asda", date: ok.date, start: "09:00" });
  });
});
