// Delete account (ZC 113). Profile → Account. Two steps: what will be
// removed, then a typed final confirmation. The deletion itself happens on
// the server (delete-account Edge Function); this only asks for it.
import { useState } from "react";
import { Modal as Dialog, Button, Input } from "./ui";

export const CONFIRM_WORD = "DELETE";

/**
 * @param {object} props
 * @param {() => Promise<string|null>} props.onDelete  resolves null on success, or a message
 * @param {boolean} [props.isPlus]  show the Zero+ cancellation line
 */
export default function DeleteAccount({ onDelete, isPlus = false }) {
  const [step, setStep] = useState(null); // null | "explain" | "confirm"
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const open = () => { setErr(""); setTyped(""); setStep("explain"); };
  const close = () => { if (!busy) setStep(null); };
  const ready = typed.trim().toUpperCase() === CONFIRM_WORD;

  const confirm = async () => {
    if (!ready || busy) return;
    setErr("");
    setBusy(true);
    let message;
    try {
      message = await onDelete();
    } catch {
      message = "We couldn't delete your account. Nothing has been removed. Please try again.";
    }
    setBusy(false);
    if (message) setErr(message);
  };

  return (
    <>
      <div style={{ textAlign: "center", marginTop: "var(--zc-space-2)" }}>
        <Button variant="tertiary" onClick={open} style={{ color: "var(--zc-danger)" }}>Delete account</Button>
      </div>

      <Dialog
        open={step === "explain"}
        onClose={close}
        title="Delete your account?"
        description="This permanently deletes your Zero Contract account. It can't be undone."
        footer={
          <>
            <Button block size="lg" variant="danger" onClick={() => setStep("confirm")}>Continue</Button>
            <Button block variant="tertiary" onClick={close}>Cancel</Button>
          </>
        }
      >
        <p className="zc-field__hint" style={{ margin: "0 0 var(--zc-space-2)" }}>We'll delete:</p>
        <ul style={{ margin: 0, paddingLeft: "var(--zc-space-5)", fontSize: "var(--zc-text-small)", lineHeight: 1.6 }}>
          <li>Your profile, settings, employers and tax settings</li>
          <li>Every shift, with its pay, travel and timesheet details</li>
          <li>Your reminders and notification settings on every device</li>
          <li>Your Zero+ status and Zero usage</li>
        </ul>
        {isPlus && (
          <p role="note" className="zc-card zc-card--warning zc-card--compact" style={{ margin: "var(--zc-space-3) 0 0", fontSize: "var(--zc-text-small)" }}>
            <strong>Your Zero+ subscription will be cancelled straight away.</strong> You won't be charged again. Time left in the current month isn't refunded.
          </p>
        )}
        <p className="zc-field__hint" style={{ margin: "var(--zc-space-3) 0 0" }}>
          Download any timesheets you need first. Payslips are never stored, so there's nothing to delete there.
        </p>
      </Dialog>

      <Dialog
        open={step === "confirm"}
        onClose={close}
        title="Final confirmation"
        description={`Type ${CONFIRM_WORD} to permanently delete your account and all of its data.`}
        footer={
          <>
            {err && <p className="zc-field__error" role="alert">{err}</p>}
            <Button block size="lg" variant="danger" loading={busy} disabled={!ready} onClick={confirm}>Delete account permanently</Button>
            <Button block variant="tertiary" onClick={close} disabled={busy}>Cancel</Button>
          </>
        }
      >
        <Input
          label={`Type ${CONFIRM_WORD} to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          disabled={busy}
          onKeyDown={(e) => { if (e.key === "Enter") confirm(); }}
        />
      </Dialog>
    </>
  );
}
