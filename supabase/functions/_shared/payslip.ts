// parse-payslip request handling, separated from Deno/unpdf/OpenAI wiring.
// Zero+ is enforced here, on the server, from public.subscriptions.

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
  if (req.method === "OPTIONS") return json("ok");
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const user = await deps.getUser(req.headers.get("Authorization"));
  if (!user) return json({ error: "unauthenticated", message: "Please sign in again." }, 401);

  if (!(await deps.isEntitled(user.id))) {
    return json({ error: "zero_plus_required", message: "Payslip upload is part of Zero+." }, 403);
  }

  if (!deps.llmConfigured) return json({ error: "no_key", message: "AI isn't switched on yet." }, 503);

  // deno-lint-ignore no-explicit-any
  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ error: "no_file", message: "No PDF received." }, 400);
  }
  const pdf = body?.pdf;
  if (!pdf || typeof pdf !== "string") return json({ error: "no_file", message: "No PDF received." }, 400);
  if (pdf.length > MAX_BASE64) return json({ error: "too_large", message: "That file is too large. Try a smaller PDF." }, 413);

  let text = "";
  try {
    const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
    text = ((await deps.extractPdfText(bytes)) || "").trim();
  } catch {
    text = "";
  }
  if (!text || text.length < 20) {
    return json({
      error: "no_text",
      message: "Couldn't read text from that PDF — it may be a scan or photo. Enter the figures manually.",
    });
  }

  try {
    const content = await deps.callLLM([
      { role: "system", content: "You extract structured data from payslips and reply with JSON only." },
      { role: "user", content: payslipPrompt(text) },
    ]);
    let fields = {};
    try {
      fields = JSON.parse(content || "{}");
    } catch {
      fields = {};
    }
    return json({ fields });
  } catch (e) {
    log("parse-payslip llm error", (e as Error)?.message || e);
    return json({ error: "llm_error", message: "Couldn't read the payslip just now — try again." }, 502);
  }
}
