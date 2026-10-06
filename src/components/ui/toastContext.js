import { createContext, useContext } from "react";

export const ToastContext = createContext(null);

/**
 * Show a short message: const toast = useToast(); toast.show("Shift saved").
 * Options: { tone: "default" | "success" | "danger", duration: ms (0 = stays) }.
 * Needs <ToastProvider> above it; without one it does nothing.
 */
export function useToast() {
  return useContext(ToastContext) || { show: () => {}, dismiss: () => {} };
}
