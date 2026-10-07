// A unique id for client created records (saved employers). Uses
// crypto.randomUUID where available, otherwise a time based fallback.
export function newId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return String(Date.now());
}
