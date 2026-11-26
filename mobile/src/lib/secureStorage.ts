// Supabase session storage backed by the device keychain (iOS) and
// keystore (Android) through expo-secure-store.
// SecureStore values are limited to about 2 KB, and a Supabase session is
// usually larger, so each value is split into chunks stored under
// "<key>.0", "<key>.1", ... with the chunk count under "<key>.n".
import * as SecureStore from "expo-secure-store";

export const CHUNK_SIZE = 1800;

// SecureStore keys may only contain letters, digits, ".", "-" and "_".
export function safeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, "_");
}

const countKey = (key: string) => `${safeKey(key)}.n`;
const chunkKey = (key: string, i: number) => `${safeKey(key)}.${i}`;

async function removeChunks(key: string): Promise<void> {
  const n = Number(await SecureStore.getItemAsync(countKey(key))) || 0;
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(chunkKey(key, i));
  await SecureStore.deleteItemAsync(countKey(key));
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const raw = await SecureStore.getItemAsync(countKey(key));
    if (raw === null) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) return null;
    const parts: string[] = [];
    for (let i = 0; i < n; i++) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i));
      if (part === null) return null; // incomplete write: treat as signed out
      parts.push(part);
    }
    return parts.join("");
  },

  async setItem(key: string, value: string): Promise<void> {
    await removeChunks(key);
    const n = Math.ceil(value.length / CHUNK_SIZE);
    for (let i = 0; i < n; i++) {
      await SecureStore.setItemAsync(chunkKey(key, i), value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
    }
    // The count goes last, so a value is only readable once fully written.
    await SecureStore.setItemAsync(countKey(key), String(n));
  },

  async removeItem(key: string): Promise<void> {
    await removeChunks(key);
  },
};
