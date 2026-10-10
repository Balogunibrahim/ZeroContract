// Zero — the ZeroContract AI money assistant.
// Premium status and the free question allowance are checked on the server
// (public.subscriptions / public.zero_usage). Logic: ../_shared/zero.ts
//
// Required secret:  OPENAI_API_KEY
// Optional secret:  ZERO_MODEL (defaults to gpt-4o-mini)
// Injected:         SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

import { handleZeroRequest } from "../_shared/zero.ts";
import { ZERO_LLM_OPTIONS } from "../_shared/zeroPolicy.ts";
import { json } from "../_shared/http.ts";
import { serveBrowser } from "../_shared/serve.ts";
import {
  consumeQuestion,
  getUsage,
  getUser,
  isEntitled,
  llmConfigured,
  openaiChat,
} from "../_shared/supabase.ts";

serveBrowser(async (req) => {
  try {
    return await handleZeroRequest(req, {
      getUser,
      isEntitled,
      consumeQuestion,
      getUsage,
      llmConfigured,
      callLLM: (messages) => openaiChat(messages, { ...ZERO_LLM_OPTIONS }),
    });
  } catch (e) {
    console.error("zero server error", (e as Error)?.message || e);
    return json({ error: "server_error", reply: "Something went wrong on my end. Try again." }, 500);
  }
});
