// A stand in for the Supabase client's auth API. Records every call, lets a
// test choose each result, and emits auth events like supabase-js does.
type Listener = (event: string, session: unknown) => void;
type Res = { data?: unknown; error?: unknown };

export const SESSION = { access_token: "a", refresh_token: "r", user: { id: "user-1", email: "ada@example.com" } };

export function fakeSupabase({ session = null as unknown, initialDelay = false } = {}) {
  const listeners = new Set<Listener>();
  let current = session;
  const calls: { method: string; args: unknown[] }[] = [];
  const results: Record<string, Res | Error | (() => Promise<Res>)> = {};
  const emit = (event: string, next: unknown) => {
    current = next;
    listeners.forEach((l) => l(event, next));
  };
  const run = async (method: string, args: unknown[], fallback: Res) => {
    calls.push({ method, args });
    const r = results[method];
    if (r instanceof Error) throw r;
    if (typeof r === "function") return r();
    return r ?? fallback;
  };
  let releaseInitial: () => void = () => {};

  const auth = {
    onAuthStateChange(cb: Listener) {
      listeners.add(cb);
      const fire = () => cb("INITIAL_SESSION", current);
      if (initialDelay) releaseInitial = fire;
      else Promise.resolve().then(fire);
      return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
    },
    async signInWithPassword(args: unknown) {
      const r = await run("signInWithPassword", [args], { data: { session: SESSION, user: SESSION.user }, error: null });
      if (!r.error && (r.data as { session?: unknown })?.session) emit("SIGNED_IN", (r.data as { session: unknown }).session);
      return r;
    },
    signUp: (args: unknown) => run("signUp", [args], { data: { session: null, user: { id: "new" } }, error: null }),
    resend: (args: unknown) => run("resend", [args], { data: {}, error: null }),
    resetPasswordForEmail: (...args: unknown[]) => run("resetPasswordForEmail", args, { data: {}, error: null }),
    async exchangeCodeForSession(code: string) {
      const r = await run("exchangeCodeForSession", [code], { data: { session: SESSION }, error: null });
      if (!r.error) emit("SIGNED_IN", SESSION);
      return r;
    },
    updateUser: (args: unknown) => run("updateUser", [args], { data: { user: SESSION.user }, error: null }),
    async signOut(args: unknown) {
      const r = await run("signOut", [args], { error: null });
      emit("SIGNED_OUT", null);
      return r;
    },
  };
  // The data tables, for screens that load once signed in: no shifts yet and
  // an existing profile, so nothing is created.
  const from = (table: string) => {
    const q = {
      select: () => q,
      eq: () => q,
      order: () => Promise.resolve({ data: [], error: null }),
      maybeSingle: () => Promise.resolve({ data: table === "profiles" ? { id: "user-1", first_name: "Ada", settings: {} } : null, error: null }),
    };
    return q;
  };
  return {
    client: { auth, from } as never,
    calls,
    results,
    emit,
    releaseInitial: () => releaseInitial(),
    called: (method: string) => calls.filter((c) => c.method === method),
  };
}
