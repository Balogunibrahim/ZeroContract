// Payslip upload on the client (ZC 080): check the file before sending it,
// turn every failure into a clear next step, and tidy the extracted values
// for review. The server (parse-payslip) validates again; this just stops
// obvious problems early and keeps messages consistent.

export const MAX_PDF_BYTES = 9 * 1024 * 1024; // matches the server's ~12 MB base64 limit
export const UPLOAD_TIMEOUT_MS = 45_000;

/** null when the file can be sent, otherwise a message saying what to do. */
export function validatePayslipFile(file) {
  if (!file) return "Choose a payslip PDF to upload.";
  const name = String(file.name || "").toLowerCase();
  const isPdf = file.type === "application/pdf" || name.endsWith(".pdf");
  if (!isPdf) return "That isn't a PDF. Upload your payslip as a PDF, or enter the figures by hand.";
  if (!file.size) return "That file is empty. Choose your payslip PDF again.";
  if (file.size > MAX_PDF_BYTES) return "That file is over 9 MB. Try a smaller PDF, or enter the figures by hand.";
  return null;
}

const MESSAGES = {
  unauthenticated: "Your session has ended. Sign in again, then try once more.",
  zero_plus_required: "Uploading payslips is part of Zero+. You can still enter the figures by hand.",
  no_key: "Payslip reading isn't available right now. Enter the figures by hand.",
  too_large: "That file is over 9 MB. Try a smaller PDF, or enter the figures by hand.",
  not_pdf: "That isn't a PDF. Upload your payslip as a PDF, or enter the figures by hand.",
  bad_file: "That file couldn't be read. Try choosing it again.",
  no_file: "That file couldn't be read. Try choosing it again.",
  no_text: "Couldn't read text from that PDF. It may be a scan or a photo. Enter the figures by hand.",
  nothing_found: "Couldn't find payslip figures in that PDF. Enter them by hand.",
  llm_error: "Couldn't read the payslip just now. Try again, or enter the figures by hand.",
  server_error: "Couldn't read the payslip just now. Try again, or enter the figures by hand.",
  timeout: "Reading the payslip is taking too long. Try again, or enter the figures by hand.",
  offline: "You're offline. Connect to the internet to upload, or enter the figures by hand.",
  read_failed: "That file couldn't be opened on this device. Try choosing it again.",
};

/** A clear message for an error code from the server or the client. */
export function uploadErrorMessage(code) {
  return MESSAGES[code] || MESSAGES.server_error;
}

/** Whether trying the same file again might work. */
export function canRetry(code) {
  return ["llm_error", "server_error", "timeout", "offline", "read_failed", "bad_file", "no_file"].includes(code);
}

const num = (v, max) => {
  if (v === null || v === undefined || v === "") return "";
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  return Number.isFinite(n) && n >= 0 && n <= max ? String(Math.round(n * 100) / 100) : "";
};
const text = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Empty review form (manual entry). */
export function blankReview() {
  return { grossPay: "", hoursPaid: "", netPay: "", incomeTax: "", nationalInsurance: "", pension: "", studentLoan: "", taxCode: "", employer: "", payPeriod: "" };
}

/**
 * Extracted fields as editable strings for the review step. Works with the
 * sanitised reply and with older replies that may contain anything.
 */
export function reviewFromFields(fields) {
  const f = fields && typeof fields === "object" ? fields : {};
  return {
    grossPay: num(f.grossPay, 1_000_000),
    hoursPaid: num(f.hoursPaid, 744),
    netPay: num(f.netPay, 1_000_000),
    incomeTax: num(f.incomeTax, 1_000_000),
    nationalInsurance: num(f.nationalInsurance, 1_000_000),
    pension: num(f.pension, 1_000_000),
    studentLoan: num(f.studentLoan, 1_000_000),
    taxCode: text(f.taxCode, 10).toUpperCase(),
    employer: text(f.employer, 80),
    payPeriod: text(f.payPeriod, 60),
  };
}

/** How many values were read from the payslip (to tell the user what to check). */
export function filledCount(review) {
  return Object.values(review || {}).filter((v) => v !== "" && v !== null && v !== undefined).length;
}

/** Recorded employer that best matches the payslip's employer name, or null. */
export function matchEmployer(names, payslipEmployer) {
  const p = String(payslipEmployer || "").trim().toLowerCase();
  if (!p) return null;
  return (
    names.find((n) => n.toLowerCase() === p) ||
    names.find((n) => n.toLowerCase().includes(p) || p.includes(n.toLowerCase())) ||
    null
  );
}

/** Review errors that block comparing. Gross pay is the one value we need. */
export function reviewErrors(review) {
  const errors = {};
  const g = review.grossPay === "" ? null : Number(review.grossPay);
  if (g === null) errors.grossPay = "Enter the gross pay from the payslip.";
  else if (!Number.isFinite(g) || g < 0) errors.grossPay = "Enter the gross pay as a number, like 512.40.";
  if (review.hoursPaid !== "") {
    const h = Number(review.hoursPaid);
    if (!Number.isFinite(h) || h < 0 || h > 744) errors.hoursPaid = "Enter the hours as a number, like 37.5, or leave it blank.";
  }
  for (const k of ["netPay", "incomeTax", "nationalInsurance", "pension", "studentLoan"]) {
    if (review[k] !== "" && !(Number.isFinite(Number(review[k])) && Number(review[k]) >= 0)) errors[k] = "Enter a number, or leave it blank.";
  }
  return errors;
}

/** Read a File as base64 (no data: prefix). */
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(Object.assign(new Error("read_failed"), { code: "read_failed" }));
    r.readAsDataURL(file);
  });
}

/** Reject after `ms` so a stuck request never leaves the user waiting forever. */
export function withTimeout(promise, ms = UPLOAD_TIMEOUT_MS) {
  let t;
  return Promise.race([
    promise.finally(() => clearTimeout(t)),
    new Promise((_, reject) => { t = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "timeout" })), ms); }),
  ]);
}
