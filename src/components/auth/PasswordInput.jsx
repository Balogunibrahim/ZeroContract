// Password field with a show/hide button. Built on the shared Field so the
// label, hint and error are linked to the input for screen readers. Each
// field has its own toggle; it starts hidden every time the screen opens.
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Field } from "../ui";

export default function PasswordInput({ label, hint, error, toggleLabel, ...inputProps }) {
  const [shown, setShown] = useState(false);
  const name = toggleLabel || `Show ${label.toLowerCase()}`;
  return (
    <Field label={label} hint={error ? undefined : hint} error={error}>
      {(a11y) => (
        <div className="zc-password">
          <input {...a11y} aria-label={label} {...inputProps} className="zc-input zc-password__input" type={shown ? "text" : "password"} />
          <button type="button" className="zc-password__toggle" aria-label={name} aria-pressed={shown} onClick={() => setShown((s) => !s)}>
            {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
      )}
    </Field>
  );
}
