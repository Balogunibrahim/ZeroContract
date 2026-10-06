// Join class names, skipping falsy values.
export function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}

// Spacing scale step (1–12) to a CSS value from tokens.css.
export function space(step) {
  if (step === undefined || step === null) return undefined;
  if (typeof step === "string") return step;
  return step === 0 ? "0" : `var(--zc-space-${step})`;
}
