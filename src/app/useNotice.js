// One short message at a time, shown as a toast (ZC 010: moved from App.jsx).
// Messages starting "Couldn't" show as errors.
import { useRef, useState } from "react";

export function useNotice() {
  const [notice, setNotice] = useState("");
  const timer = useRef(null);
  const show = (message, ms = 6000) => {
    clearTimeout(timer.current);
    setNotice(message);
    timer.current = setTimeout(() => setNotice(""), ms);
  };
  const clear = () => {
    clearTimeout(timer.current);
    setNotice("");
  };
  return { notice, show, clear, tone: notice.startsWith("Couldn't") ? "danger" : "success" };
}
