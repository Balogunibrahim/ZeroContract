// Zero+ billing on the client (ZC 010: moved from App.jsx). Access itself is
// decided on the server (ZC 101); this only opens Stripe and reports back.
//   paywall                   { open, reason }
//   openPaywall(reason), closePaywall()
//   manageBilling()           open the Stripe billing portal
// On return from Stripe Checkout (?checkout=success) the profile is polled
// until Zero+ shows, because the webhook can lag a second or two.
import { useEffect, useEffectEvent, useState } from "react";
import { supabase } from "../../lib/supabaseClient";

export function useBilling({ refreshProfile, notify }) {
  const [paywall, setPaywall] = useState({ open: false, reason: "" });

  const manageBilling = async () => {
    try {
      const { data } = await supabase.functions.invoke("billing-portal", { body: {} });
      if (data?.url) { window.location.href = data.url; return; }
      notify(data?.message || "Couldn't open billing right now.", 5000);
    } catch {
      notify("Couldn't open billing right now.", 5000);
    }
  };

  // Runs once on mount; useEffectEvent gives it the latest callbacks.
  const refreshAfterCheckout = useEffectEvent(() => refreshProfile());
  const notifyAfterCheckout = useEffectEvent((message) => notify(message));
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("checkout");
    if (!result) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (result !== "success") return;
    let tries = 0;
    const poll = async () => {
      tries += 1;
      const p = await refreshAfterCheckout();
      if (p?.settings?.zeroPlus) {
        notifyAfterCheckout("You're on Zero+ 🎉 Unlimited Zero and the payslip checker are unlocked.");
      } else if (tries < 6) {
        setTimeout(poll, 1500);
      } else {
        notifyAfterCheckout("Payment received — your Zero+ access will appear shortly.");
      }
    };
    poll();
  }, []);

  return {
    paywall,
    openPaywall: (reason) => setPaywall({ open: true, reason: reason || "" }),
    closePaywall: () => setPaywall({ open: false, reason: "" }),
    manageBilling,
  };
}
