// supabase.functions.invoke() turns any non-2xx reply into an error whose
// `context` is the raw Response. Read the status and JSON body from it.
export async function readFunctionError(error) {
  const res = error?.context;
  if (!res || typeof res.status !== "number") return { status: null, body: null };
  let body;
  try {
    body = await (typeof res.clone === "function" ? res.clone() : res).json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}
