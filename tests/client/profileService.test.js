import { describe, it, expect } from "vitest";
import { saveProfileUpdates, splitProfileUpdates, newProfileRow, getProfile, createProfile, profileFieldsFromUser, EDITABLE_COLUMNS } from "../../src/services/profileService.js";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ROOT, toPosix } from "../helpers/paths.js";

// Records what the app would send to Supabase.
function fakeSupabase({ updateResult = { data: { id: "u1" }, error: null }, rpcResult = { data: { id: "u1", settings: {} }, error: null } } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        update(values) {
          calls.push({ type: "update", table, values });
          const chain = { eq: () => chain, select: () => chain, maybeSingle: async () => updateResult };
          return chain;
        },
      };
    },
    async rpc(name, args) {
      calls.push({ type: "rpc", name, args });
      return rpcResult;
    },
  };
}

describe("client profile saves", () => {
  it("sends only the changed settings keys, via update_my_settings", async () => {
    const sb = fakeSupabase();
    await saveProfileUpdates(sb, "u1", { settingsPatch: { theme: "dark" } });
    expect(sb.calls).toEqual([{ type: "rpc", name: "update_my_settings", args: { p_patch: { theme: "dark" } } }]);
  });

  it("never sends Stripe controlled keys", async () => {
    const sb = fakeSupabase();
    await saveProfileUpdates(sb, "u1", {
      settingsPatch: { theme: "dark", zeroPlus: true, zeroPlusStatus: "active", stripeCustomerId: "cus_x", stripeSubscriptionId: "sub_x" },
    });
    expect(sb.calls[0].args.p_patch).toEqual({ theme: "dark" });
  });

  it("refuses a full settings object so stale copies can't be written back", async () => {
    const sb = fakeSupabase();
    await expect(saveProfileUpdates(sb, "u1", { settings: { theme: "dark", zeroPlus: false } })).rejects.toThrow(/settingsPatch/);
    expect(sb.calls).toHaveLength(0);
  });

  it("updates plain columns without touching settings", async () => {
    const sb = fakeSupabase();
    await saveProfileUpdates(sb, "u1", { first_name: "Baloo", tax_region: "scotland" });
    expect(sb.calls).toEqual([{ type: "update", table: "profiles", values: { first_name: "Baloo", tax_region: "scotland" } }]);
  });

  it("can't change the profile id", () => {
    expect(splitProfileUpdates({ id: "someone-else", first_name: "x" }).columns).toEqual({ first_name: "x" });
  });

  it("new profile rows also drop protected keys", () => {
    const row = newProfileRow("u1", { first_name: "A" }, { settingsPatch: { zeroPlus: true, employers: [] } }, new Date("2026-10-07T12:00:00Z"));
    expect(row).toEqual({ first_name: "A", id: "u1", privacy_consent: true, privacy_consent_at: "2026-10-07T12:00:00.000Z", settings: { employers: [] } });
  });

  it("reports a missing profile so the caller can create it", async () => {
    const sb = fakeSupabase({ rpcResult: { data: { id: null, settings: null }, error: null } });
    const r = await saveProfileUpdates(sb, "u1", { settingsPatch: { theme: "dark" } });
    expect(r).toEqual({ profile: null, error: null, cause: null });
  });
});

// ZC 012: profile reads, creation and deliberate handling of sensitive fields.
function chainSupabase(result) {
  const calls = [];
  return {
    calls,
    from(table) {
      const q = { table, ops: [] };
      calls.push(q);
      const chain = new Proxy({}, {
        get(_, op) {
          if (op === "then") return result instanceof Error ? (res, rej) => Promise.reject(result).then(res, rej) : (res, rej) => Promise.resolve(result).then(res, rej);
          return (...args) => { q.ops.push([op, ...args]); return chain; };
        },
      });
      return chain;
    },
    async rpc(name, args) { calls.push({ rpc: name, args }); if (result instanceof Error) throw result; return result; },
  };
}

describe("ZC 012: reading the profile", () => {
  it("reads the signed in user's row, null when there isn't one yet", async () => {
    const sb = chainSupabase({ data: null, error: null });
    expect(await getProfile(sb, "u1")).toEqual({ profile: null, error: null, cause: null });
    expect(sb.calls[0]).toEqual({ table: "profiles", ops: [["select", "*"], ["eq", "id", "u1"], ["maybeSingle"]] });
  });

  it("returns the profile", async () => {
    const r = await getProfile(chainSupabase({ data: { id: "u1", first_name: "A" }, error: null }), "u1");
    expect(r.profile).toEqual({ id: "u1", first_name: "A" });
  });

  it("a failed read is an error, not a missing profile (so no duplicate gets created)", async () => {
    for (const result of [{ data: null, error: { message: "timeout" } }, new Error("Failed to fetch")]) {
      const r = await getProfile(chainSupabase(result), "u1");
      expect(r.profile).toBeNull();
      expect(r.error).toBe("Couldn't load your profile. Check your connection and try again.");
      expect(r.cause).toMatch(/timeout|Failed to fetch/);
    }
  });
});

describe("ZC 012: creating the profile", () => {
  it("inserts the starting fields with the consent record, and returns the row", async () => {
    const sb = chainSupabase({ data: { id: "u1" }, error: null });
    const r = await createProfile(sb, "u1", { first_name: "Ibrahim", last_name: "B", profession: "Carer", tax_region: "scotland" });
    expect(r).toEqual({ profile: { id: "u1" }, error: null, cause: null });
    const [op, row] = sb.calls[0].ops[0];
    expect(op).toBe("insert");
    expect(row).toMatchObject({ id: "u1", first_name: "Ibrahim", last_name: "B", profession: "Carer", tax_region: "scotland", privacy_consent: true });
    expect(new Date(row.privacy_consent_at).toString()).not.toBe("Invalid Date");
  });

  it("drops anything that isn't an editable column from the starting fields", async () => {
    const sb = chainSupabase({ data: { id: "u1" }, error: null });
    await createProfile(sb, "u1", { first_name: "A", id: "someone-else", owed_reminder_sent_on: "2026-01-01", privacy_consent: false });
    const row = sb.calls[0].ops[0][1];
    expect(row.id).toBe("u1");
    expect(row.privacy_consent).toBe(true);
    expect(row).not.toHaveProperty("owed_reminder_sent_on");
  });

  it("refuses a whole settings object (only changed keys may be sent) and inserts nothing", async () => {
    const sb = chainSupabase({ data: { id: "u1" }, error: null });
    const r = await createProfile(sb, "u1", { first_name: "A", settings: { zeroPlus: true } });
    expect(r.profile).toBeNull();
    expect(r.cause).toMatch(/settingsPatch/);
    expect(sb.calls).toHaveLength(0);
  });

  it("surfaces a failed insert as a plain message", async () => {
    const r = await createProfile(chainSupabase({ data: null, error: { message: "duplicate key" } }), "u1", { first_name: "A" });
    expect(r).toEqual({ profile: null, error: "Couldn't set up your profile. Check your connection and try again.", cause: "duplicate key" });
  });
});

describe("ZC 012: starting fields for a new user", () => {
  it("uses the sign up form when there is one, trimmed", () => {
    expect(profileFieldsFromUser({ email: "a@b.c" }, { first_name: " Ibrahim ", last_name: " Balogun ", profession: " Carer ", tax_region: "scotland" }))
      .toEqual({ first_name: "Ibrahim", last_name: "Balogun", profession: "Carer", tax_region: "scotland" });
  });

  it("otherwise uses the sign in provider's name", () => {
    expect(profileFieldsFromUser({ email: "a@b.c", user_metadata: { full_name: "Ibrahim Ade Balogun" } }))
      .toEqual({ first_name: "Ibrahim", last_name: "Ade Balogun", profession: "", tax_region: "rest_of_uk" });
  });

  it("falls back to the email name, then a friendly default", () => {
    expect(profileFieldsFromUser({ email: "baloo@example.com" }).first_name).toBe("baloo");
    expect(profileFieldsFromUser({}).first_name).toBe("there");
  });
});

describe("ZC 012: sensitive fields", () => {
  it("only the editable columns can be updated", () => {
    expect(EDITABLE_COLUMNS).toEqual(["first_name", "last_name", "profession", "tax_region", "other_income", "home_address"]);
    const { columns } = splitProfileUpdates({
      first_name: "A", other_income: 5000, home_address: "1 High St",
      id: "x", privacy_consent: false, privacy_consent_at: null, created_at: "2020-01-01", owed_reminder_sent_on: "2026-01-01",
    });
    expect(columns).toEqual({ first_name: "A", other_income: 5000, home_address: "1 High St" });
  });

  it("an update with only blocked fields sends nothing", async () => {
    const sb = chainSupabase({ data: { id: "u1" }, error: null });
    const r = await saveProfileUpdates(sb, "u1", { privacy_consent: false, owed_reminder_sent_on: "2026-01-01" });
    expect(sb.calls).toHaveLength(0);
    expect(r).toEqual({ profile: null, error: null, cause: null });
  });

  it("save errors are plain messages, including network failures", async () => {
    for (const result of [{ data: null, error: { message: "permission denied" } }, new Error("Failed to fetch")]) {
      const cols = await saveProfileUpdates(chainSupabase(result), "u1", { first_name: "A" });
      const settings = await saveProfileUpdates(chainSupabase(result), "u1", { settingsPatch: { theme: "dark" } });
      for (const r of [cols, settings]) {
        expect(r.error).toBe("Couldn't save your changes. Check your connection and try again.");
        expect(r.cause).toMatch(/permission denied|Failed to fetch/);
      }
    }
  });

  it("no component queries the profiles table directly", () => {
    const root = ROOT;
    const files = (dir) => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.jsx?$/.test(n) ? [p] : [];
    });
    const hits = files(join(root, "src")).filter((p) => !toPosix(p).endsWith("services/profileService.js") && /from\(\s*["'`]profiles["'`]\s*\)/.test(readFileSync(p, "utf8")));
    expect(hits).toEqual([]);
  });
});
