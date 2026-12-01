// Where the app's shortcuts lead: Zero's suggestions and the Home and Money
// buttons. Adding a shift and reviewing unpaid shifts open Work ready for
// that job (the form, or the Unpaid filter). Each request carries a fresh
// stamp so Work acts on every tap, even the same one twice.
import { useRouter, type Href } from "expo-router";

export type Target = "work" | "unpaid" | "money" | "travel" | "zero" | "addShift" | string;

const PLAIN: Record<string, Href> = { work: "/work", money: "/money", travel: "/work", zero: "/zero" };

/** The unpaid insights (web lib/finance/home.js) lead to unpaid shifts. */
export const UNPAID_INSIGHTS = new Set(["overdue", "unpaid"]);

export function useGo() {
  const router = useRouter();
  return (target: Target) => {
    const stamp = String(Date.now());
    if (target === "addShift") router.navigate({ pathname: "/work", params: { add: stamp } });
    else if (target === "unpaid") router.navigate({ pathname: "/work", params: { filter: "unpaid", at: stamp } });
    else router.navigate(PLAIN[target] ?? "/work");
  };
}
