// parse-payslip — reads an uploaded UK payslip PDF and returns structured fields.
// Zero+ only, enforced server side. The PDF is not stored; its text is sent to
// the LLM provider for extraction. Logic: ../_shared/payslip.ts
//
// Required secret: OPENAI_API_KEY
// Injected:        SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { extractText, getDocumentProxy } from "https://esm.sh/unpdf@0.12.1";
import { handleParsePayslip } from "../_shared/payslip.ts";
import { json } from "../_shared/http.ts";
import { serveBrowser } from "../_shared/serve.ts";
import { getUser, isEntitled, llmConfigured, openaiChat } from "../_shared/supabase.ts";

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const doc = await getDocumentProxy(bytes);
  const res = await extractText(doc, { mergePages: true });
  return Array.isArray(res.text) ? res.text.join("\n") : res.text || "";
}

serveBrowser(async (req) => {
  try {
    return await handleParsePayslip(req, {
      getUser,
      isEntitled,
      llmConfigured,
      extractPdfText,
      callLLM: (messages) => openaiChat(messages, { temperature: 0, max_tokens: 300, jsonMode: true }),
    });
  } catch (e) {
    console.error("parse-payslip server error", (e as Error)?.message || e);
    return json({ error: "server_error", message: "Something went wrong reading the payslip." }, 500);
  }
});
