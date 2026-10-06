import { describe, it, expect } from "vitest";
import { saveProfileUpdates, splitProfileUpdates, newProfileRow } from "../../src/services/profileService.js";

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
    const row = newProfileRow("u1", { first_name: "A" }, { settingsPatch: { zeroPlus: true, employers: [] } });
    expect(row).toEqual({ first_name: "A", id: "u1", settings: { employers: [] } });
  });

  it("reports a missing profile so the caller can create it", async () => {
    const sb = fakeSupabase({ rpcResult: { data: { id: null, settings: null }, error: null } });
    const r = await saveProfileUpdates(sb, "u1", { settingsPatch: { theme: "dark" } });
    expect(r).toEqual({ profile: null, error: null });
  });
});
