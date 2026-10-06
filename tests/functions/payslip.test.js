import { describe, it, expect } from "vitest";
import { handleParsePayslip } from "../../supabase/functions/_shared/payslip.ts";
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
    expect(r.body.fields).toEqual({ grossPay: 512.4, hoursPaid: 42 });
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
