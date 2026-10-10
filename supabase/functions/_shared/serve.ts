// Deno-only: serve a browser facing Edge Function with the CORS allowlist
// (audit S8). Optional secret CORS_ALLOWED_ORIGINS overrides the default list.
import { allowedOrigins, withCors } from "./cors.ts";

export function serveBrowser(handler: (req: Request) => Response | Promise<Response>) {
  Deno.serve(withCors(handler, allowedOrigins(Deno.env.get("CORS_ALLOWED_ORIGINS"))));
}
