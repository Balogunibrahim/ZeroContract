// ZC 112 (moved here by ZC 010): sign out after 30 minutes of inactivity
// while the app is on screen, with a 1 minute warning. Backgrounding the
// app (switching apps, locking the phone) pauses the count and never signs
// you out. Automatic sign outs end this device's session only.
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { createIdleTimer } from "../../lib/idleTimer";
import { signOutThisDevice } from "../../services/authService";

export function useIdleSignOut() {
  const [warning, setWarning] = useState(false);
  const resetIdle = useRef(() => {});

  useEffect(() => {
    const idle = createIdleTimer({
      onWarn: () => setWarning(true),
      onActive: () => setWarning(false),
      onExpire: () => { setWarning(false); signOutThisDevice(supabase); },
    });
    resetIdle.current = () => idle.activity();
    const events = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "click"];
    let last = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - last > 2000) { last = now; idle.activity(); }
    };
    const onVis = () => (document.visibilityState === "hidden" ? idle.pause() : idle.resume());
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVis);
    if (document.visibilityState === "hidden") idle.pause(); else idle.resume();
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      document.removeEventListener("visibilitychange", onVis);
      idle.stop();
    };
  }, []);

  return {
    warning,
    stayActive: () => resetIdle.current(),
    signOutNow: () => signOutThisDevice(supabase),
  };
}
