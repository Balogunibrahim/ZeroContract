import { CHUNK_SIZE, safeKey, secureStorage } from "@/lib/secureStorage";

const mockStore = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => (mockStore.has(k) ? mockStore.get(k)! : null)),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid key ${k}`);
    if (v.length > 2048) throw new Error("value too large");
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => { mockStore.delete(k); }),
}));

beforeEach(() => mockStore.clear());

describe("secure session storage", () => {
  const key = "sb-jsvpkkvlnixehpixkkhs-auth-token";

  it("round trips a session larger than one SecureStore value", async () => {
    const session = JSON.stringify({ access_token: "a".repeat(5000), refresh_token: "r" });
    await secureStorage.setItem(key, session);
    expect(await secureStorage.getItem(key)).toBe(session);
    expect(mockStore.get(`${key}.n`)).toBe(String(Math.ceil(session.length / CHUNK_SIZE)));
  });

  it("returns null when nothing is stored", async () => {
    expect(await secureStorage.getItem(key)).toBeNull();
  });

  it("a shorter value replaces a longer one without leftover chunks", async () => {
    await secureStorage.setItem(key, "x".repeat(4000));
    await secureStorage.setItem(key, "short");
    expect(await secureStorage.getItem(key)).toBe("short");
    expect([...mockStore.keys()].sort()).toEqual([`${key}.0`, `${key}.n`]);
  });

  it("remove deletes every chunk", async () => {
    await secureStorage.setItem(key, "y".repeat(4000));
    await secureStorage.removeItem(key);
    expect(mockStore.size).toBe(0);
  });

  it("an incomplete write reads as signed out, not as a corrupt session", async () => {
    await secureStorage.setItem(key, "z".repeat(4000));
    mockStore.delete(`${key}.1`);
    expect(await secureStorage.getItem(key)).toBeNull();
  });

  it("makes keys SecureStore accepts", () => {
    expect(safeKey("sb:auth token/1")).toBe("sb_auth_token_1");
  });
});
