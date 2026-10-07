// ZC 080: payslip upload checks, messages and review values.
import { describe, it, expect } from "vitest";
import {
  validatePayslipFile, uploadErrorMessage, canRetry, reviewFromFields, blankReview, filledCount,
  matchEmployer, reviewErrors, withTimeout, MAX_PDF_BYTES,
} from "../../src/lib/payslipUpload.js";

const file = (o) => ({ name: "payslip.pdf", type: "application/pdf", size: 1000, ...o });

describe("file checks before upload", () => {
  it("accepts a PDF by type or extension", () => {
    expect(validatePayslipFile(file())).toBeNull();
    expect(validatePayslipFile(file({ type: "", name: "March.PDF" }))).toBeNull();
  });
  it("rejects other files, empty files and files over 9 MB with a next step", () => {
    expect(validatePayslipFile(null)).toMatch(/Choose a payslip PDF/);
    expect(validatePayslipFile(file({ type: "image/jpeg", name: "photo.jpg" }))).toMatch(/isn't a PDF.*by hand/);
    expect(validatePayslipFile(file({ size: 0 }))).toMatch(/empty/);
    expect(validatePayslipFile(file({ size: MAX_PDF_BYTES + 1 }))).toMatch(/over 9 MB/);
  });
});

describe("error messages", () => {
  it("every server code has a clear message that says what to do", () => {
    for (const code of ["unauthenticated", "zero_plus_required", "no_key", "too_large", "not_pdf", "bad_file", "no_text", "nothing_found", "llm_error", "server_error", "timeout", "offline", "read_failed"]) {
      const m = uploadErrorMessage(code);
      expect(m.length).toBeGreaterThan(20);
      expect(m).not.toMatch(/undefined|null|error code/i);
    }
  });
  it("unknown codes fall back to a safe retry message", () => {
    expect(uploadErrorMessage("weird")).toBe(uploadErrorMessage("server_error"));
  });
  it("only temporary problems offer Try again", () => {
    expect(canRetry("llm_error")).toBe(true);
    expect(canRetry("timeout")).toBe(true);
    expect(canRetry("not_pdf")).toBe(false);
    expect(canRetry("zero_plus_required")).toBe(false);
  });
});

describe("review values", () => {
  it("turns extracted fields into editable strings", () => {
    expect(reviewFromFields({ grossPay: 512.4, hoursPaid: "42", netPay: "£1,450.10", taxCode: "1257l", employer: "  ACME  Ltd " })).toMatchObject({
      grossPay: "512.4", hoursPaid: "42", netPay: "1450.1", taxCode: "1257L", employer: "ACME Ltd", incomeTax: "",
    });
  });
  it("drops anything implausible or unexpected (older server replies)", () => {
    const r = reviewFromFields({ grossPay: -5, hoursPaid: 10000, incomeTax: "abc", hack: "<script>" });
    expect(r).toMatchObject({ grossPay: "", hoursPaid: "", incomeTax: "" });
    expect(r.hack).toBeUndefined();
    expect(reviewFromFields(null)).toEqual(blankReview());
  });
  it("counts what was read", () => {
    expect(filledCount(reviewFromFields({ grossPay: 1, hoursPaid: 2 }))).toBe(2);
    expect(filledCount(blankReview())).toBe(0);
  });
  it("matches the payslip employer to a recorded one", () => {
    expect(matchEmployer(["Tesco", "Asda"], "TESCO STORES LTD")).toBe("Tesco");
    expect(matchEmployer(["Tesco"], "asda")).toBeNull();
    expect(matchEmployer(["Tesco"], "")).toBeNull();
  });
  it("gross pay is required to compare; other values must be numbers if given", () => {
    expect(reviewErrors(blankReview()).grossPay).toMatch(/Enter the gross pay/);
    expect(reviewErrors({ ...blankReview(), grossPay: "abc" }).grossPay).toMatch(/as a number/);
    expect(reviewErrors({ ...blankReview(), grossPay: "500", hoursPaid: "x", pension: "-1" })).toMatchObject({ hoursPaid: expect.any(String), pension: expect.any(String) });
    expect(reviewErrors({ ...blankReview(), grossPay: "500", hoursPaid: "40" })).toEqual({});
  });
});

describe("timeout", () => {
  it("rejects with a timeout code when the server is too slow", async () => {
    await expect(withTimeout(new Promise(() => {}), 10)).rejects.toMatchObject({ code: "timeout" });
    await expect(withTimeout(Promise.resolve(5), 1000)).resolves.toBe(5);
  });
});
