// One short message at a time, shown as a toast (ZC 010: moved from App.jsx).
// Messages starting "Couldn't" show as errors.
// ZC 132: an error can carry an action, e.g. { label: "Try again", run },
// shown as a button in the toast; errors stay up longer so there's time to use it.
import { useRef, useState } from "react";

export const ERROR_MS = 10000;

export function useNotice() {
  const [state, setState] = useState({ notice: "", action: null });
  const timer = useRef(null);
  const show = (message, ms = 6000, action = null) => {
    clearTimeout(timer.current);
    setState({ notice: message, action });
    timer.current = setTimeout(() => setState({ notice: "", action: null }), ms);
  };
  const clear = () => {
    clearTimeout(timer.current);
    setState({ notice: "", action: null });
  };
  const runAction = () => {
    const run = state.action?.run;
    clear();
    if (run) run();
  };
  const { notice, action } = state;
  return { notice, action, show, clear, runAction, tone: notice.startsWith("Couldn't") ? "danger" : "success" };
}
