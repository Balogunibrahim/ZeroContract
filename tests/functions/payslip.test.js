import { describe, it, expect } from "vitest";
import { handleParsePayslip, sanitizePayslipFields, cleanNumber, looksLikePdf } from "../../supabase/functions/_shared/payslip.ts";
import { createServer, post, pdfBase64 } from "./fakes.js";

async function parse(server, auth, body = { pdf: pdfBase64 }, extra) {
  const res = await handleParsePayslip(post(body, auth), server.payslipDeps(extra));
  return { status: res.status, body: await res.json() };
}

describe("parse-payslip Edge Function", () => {
  it("a Zero+ user can use the payslip checker", async () => {
    const s = createServer();
    s.subscriptions.set("plus", { status: "active" });
    const r = await parse(s, s.signIn("plus"));
    expect(r.status).toBe(200);
    expect(r.body.fields).toMatchObject({ grossPay: 512.4, hoursPaid: 42, netPay: null, employer: null });
  });

  it("a free user is refused server side, whatever the frontend did", async () => {
    const s = createServer();
    const r = await parse(s, s.signIn("free"), { pdf: pdfBase64, isPlus: true, settings: { zeroPlus: true } });
    expect(r.status).toBe(403);
    expect(r.body.error).toBe("zero_plus_required");
    expect(s.llmCalls).toHaveLength(0);
  });

  it("rejects unauthenticated requests", async () => {
    const s = createServer();
    expect((await parse(s, null)).status).toBe(401);
  });

  it("rejects oversized uploads", async () => {
    const s = createServer();
    s.subscriptions.set("plus", { status: "active" });
    const r = await parse(s, s.signIn("plus"), { pdf: "A".repeat(12_000_001) });
    expect(r.status).toBe(413);
  });
});

describe("ZC 080: upload validation and safe output", () => {
  const plus = () => {
    const s = createServer();
    s.subscriptions.set("plus", { status: "active" });
    return { s, auth: s.signIn("plus") };
  };

  it("rejects a file that isn't a PDF before reading it", async () => {
    const { s, auth } = plus();
    const r = await parse(s, auth, { pdf: btoa("GIF89a not a pdf at all") });
    expect(r.status).toBe(415);
    expect(r.body.error).toBe("not_pdf");
    expect(s.llmCalls).toHaveLength(0);
  });

  it("rejects data that isn't valid base64", async () => {
    const { s, auth } = plus();
    const r = await parse(s, auth, { pdf: "%%%not base64%%%" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("bad_file");
  });

  it("a scanned PDF with no text asks for manual entry", async () => {
    const { s, auth } = plus();
    const r = await parse(s, auth, undefined, { extractPdfText: async () => "" });
    expect(r.body.error).toBe("no_text");
    expect(s.llmCalls).toHaveLength(0);
  });

  it("model output is sanitised to the expected fields only", async () => {
    const { s, auth } = plus();
    const callLLM = async () => JSON.stringify({ grossPay: "£1,234.50", netPay: -5, hoursPaid: 9999, employer: "  ACME\u0007 Ltd  ", taxCode: "1257l<script>", injected: "<img onerror=x>", apiKey: "sk-123" });
    const r = await parse(s, auth, undefined, { callLLM });
    expect(r.status).toBe(200);
    expect(r.body.fields).toEqual({ grossPay: 1234.5, netPay: null, hoursPaid: null, incomeTax: null, nationalInsurance: null, pension: null, studentLoan: null, taxCode: "1257LSCRIP", employer: "ACME Ltd", payPeriod: null });
    expect(r.body.fields.injected).toBeUndefined();
  });

  it("nothing usable found asks for manual entry", async () => {
    const { s, auth } = plus();
    const r = await parse(s, auth, undefined, { callLLM: async () => "not json" });
    expect(r.body.error).toBe("nothing_found");
  });

  it("model failure is a 502 with a retry message", async () => {
    const { s, auth } = plus();
    const r = await parse(s, auth, undefined, { callLLM: async () => { throw new Error("boom"); } });
    expect(r.status).toBe(502);
    expect(r.body.error).toBe("llm_error");
  });

  it("payslip replies are never cached", async () => {
    const { s, auth } = plus();
    const res = await handleParsePayslip(post({ pdf: pdfBase64 }, auth), s.payslipDeps());
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const refused = await handleParsePayslip(post({ pdf: pdfBase64 }, null), s.payslipDeps());
    expect(refused.headers.get("Cache-Control")).toBe("no-store");
  });

  it("the payslip text is never logged", async () => {
    const { s, auth } = plus();
    const logged = [];
    await parse(s, auth, undefined, { log: (...a) => logged.push(a.join(" ")), callLLM: async () => { throw new Error("boom"); } });
    expect(logged.join(" ")).not.toContain("ACME LTD PAYSLIP");
  });

  it("helpers", () => {
    expect(cleanNumber("12.345", 100)).toBe(12.35);
    expect(cleanNumber("abc", 100)).toBeNull();
    expect(cleanNumber(101, 100)).toBeNull();
    expect(looksLikePdf(new TextEncoder().encode("%PDF-1.7"))).toBe(true);
    expect(looksLikePdf(new TextEncoder().encode("PK zip"))).toBe(false);
    expect(sanitizePayslipFields(null).found).toBe(0);
  });
});
