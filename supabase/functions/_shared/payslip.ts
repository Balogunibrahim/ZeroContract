// parse-payslip request handling, separated from Deno/unpdf/OpenAI wiring.
// Zero+ is enforced here, on the server, from public.subscriptions.
// ZC 080: the upload is checked to be a real PDF, the model's output is
// sanitised to the expected fields, and replies are marked no-store.

import { json, type AuthUser } from "./http.ts";
import type { ChatMessage } from "./zero.ts";

export type PayslipDeps = {
  getUser(authHeader: string | null): Promise<AuthUser | null>;
  isEntitled(userId: string): Promise<boolean>;
  llmConfigured: boolean;
  extractPdfText(bytes: Uint8Array): Promise<string>;
  callLLM(messages: ChatMessage[]): Promise<string>; // returns the JSON string
  log?: (...args: unknown[]) => void;
};

// ~9 MB PDF once base64 encoded.
const MAX_BASE64 = 12_000_000;

// Payslip data is private: replies are never cached by browsers or proxies.
// The PDF and its text are not stored or logged anywhere (ZC 080).
function reply(body: unknown, status = 200): Response {
  const res = json(body, status);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

const NUMBER_FIELDS = ["grossPay", "netPay", "hoursPaid", "incomeTax", "nationalInsurance", "pension", "studentLoan"] as const;
const TEXT_FIELDS = ["taxCode", "employer", "payPeriod"] as const;
export type PayslipFields = {
  grossPay: number | null; netPay: number | null; hoursPaid: number | null;
  incomeTax: number | null; nationalInsurance: number | null; pension: number | null; studentLoan: number | null;
  taxCode: string | null; employer: string | null; payPeriod: string | null;
};

/** A money or hours value from the model: number or "£1,234.50". null if missing or implausible. */
export function cleanNumber(v: unknown, max: number): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[£,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

/** Short text from the model: trimmed, control characters removed, length capped. */
export function cleanText(v: unknown, maxLen: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
  return t || null;
}

/**
 * Only the expected keys, with plausible values. The model's output is
 * untrusted: anything else is dropped. Hours are capped at 744 (a month).
 */
export function sanitizePayslipFields(raw: unknown): { fields: PayslipFields; found: number } {
  // deno-lint-ignore no-explicit-any
  const r: any = raw && typeof raw === "object" ? raw : {};
  const fields = {} as PayslipFields;
  for (const k of NUMBER_FIELDS) fields[k] = cleanNumber(r[k], k === "hoursPaid" ? 744 : 1_000_000);
  fields.taxCode = cleanText(r.taxCode, 20)?.toUpperCase().replace(/[^A-Z0-9 ]/g, "").trim().slice(0, 10) || null;
  fields.employer = cleanText(r.employer, 80);
  fields.payPeriod = cleanText(r.payPeriod, 60);
  const found = [...NUMBER_FIELDS, ...TEXT_FIELDS].filter((k) => fields[k] !== null).length;
  return { fields, found };
}

/** True when the bytes start like a PDF ("%PDF-"). */
export function looksLikePdf(bytes: Uint8Array): boolean {
  return bytes.length > 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export function payslipPrompt(text: string): string {
  return [
    "Extract fields from this UK payslip text. Return JSON only with these keys, using null if a value isn't present:",
    "grossPay (number), netPay (number), hoursPaid (number|null), taxCode (string|null), incomeTax (number|null), nationalInsurance (number|null), pension (number|null), studentLoan (number|null), employer (string|null), payPeriod (string|null).",
    "Numbers must be plain (no currency symbols or commas). If several 'gross' figures appear, use the gross for THIS period (not year-to-date).",
    "",
    "PAYSLIP TEXT:",
    text.slice(0, 6000),
  ].join("\n");
}

export async function handleParsePayslip(req: Request, deps: PayslipDeps): Promise<Response> {
  const log = deps.log || console.error;
  if (req.method === "OPTIONS") return reply("ok");
  if (req.method !== "POST") return reply({ error: "method" }, 405);

  const user = await deps.getUser(req.headers.get("Authorization"));
  if (!user) return reply({ error: "unauthenticated", message: "Please sign in again." }, 401);

  if (!(await deps.isEntitled(user.id))) {
    return reply({ error: "zero_plus_required", message: "Payslip upload is part of Zero+." }, 403);
  }

  if (!deps.llmConfigured) return reply({ error: "no_key", message: "AI isn't switched on yet." }, 503);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "no_file", message: "No PDF received." }, 400);
  }
  const pdf = body?.pdf;
  if (!pdf || typeof pdf !== "string") return reply({ error: "no_file", message: "No PDF received." }, 400);
  if (pdf.length > MAX_BASE64) return reply({ error: "too_large", message: "That file is too large. Try a smaller PDF." }, 413);

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
  } catch {
    return reply({ error: "bad_file", message: "That file couldn't be read. Try choosing it again." }, 400);
  }
  if (!looksLikePdf(bytes)) {
    return reply({ error: "not_pdf", message: "That isn't a PDF. Upload your payslip as a PDF, or enter the figures by hand." }, 415);
  }

  let text = "";
  try {
    text = ((await deps.extractPdfText(bytes)) || "").trim();
  } catch {
    text = "";
  }
  if (!text || text.length < 20) {
    return reply({
      error: "no_text",
      message: "Couldn't read text from that PDF. It may be a scan or a photo. Enter the figures by hand.",
    });
  }

  try {
    const content = await deps.callLLM([
      { role: "system", content: "You extract structured data from payslips and reply with JSON only." },
      { role: "user", content: payslipPrompt(text) },
    ]);
    let raw: unknown = {};
    try {
      raw = JSON.parse(content || "{}");
    } catch {
      raw = {};
    }
    const { fields, found } = sanitizePayslipFields(raw);
    if (found === 0) {
      return reply({ error: "nothing_found", message: "Couldn't find payslip figures in that PDF. Enter them by hand." });
    }
    return reply({ fields });
  } catch (e) {
    log("parse-payslip llm error", (e as Error)?.message || e);
    return reply({ error: "llm_error", message: "Couldn't read the payslip just now. Try again, or enter the figures by hand." }, 502);
  }
}
