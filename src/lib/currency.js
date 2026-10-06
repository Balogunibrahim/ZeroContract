// The user's display currency (profile.settings.currency). Set once by the
// app shell; read by formatting helpers. Tax maths is always UK/GBP.
const SYMBOLS = { GBP: "£", EUR: "€", USD: "$" };
let active = "GBP";

export function setCurrency(code) {
  if (SYMBOLS[code]) active = code;
}
export function currencyCode() {
  return active;
}
export function currencySymbol() {
  return SYMBOLS[active] || "£";
}
