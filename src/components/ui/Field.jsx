import { useId } from "react";
import { AlertCircle, AlertTriangle } from "lucide-react";
import { cx } from "./cx";

/**
 * Label + control + hint/error, wired up for screen readers.
 * Every form control gets a visible label (spec: labels for all controls).
 * `children` is a function receiving the props the control needs.
 * error blocks the action (red); warning is advisory and never blocks (amber).
 */
export function Field({ label, hint, error, warning, optional = false, id, className, children }) {
  const autoId = useId();
  const controlId = id || `zc-${autoId.replace(/:/g, "")}`;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const warningId = !error && warning ? `${controlId}-warning` : undefined;
  const describedBy = [errorId, warningId, hintId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cx("zc-field", className)}>
      <label className="zc-field__label" htmlFor={controlId}>
        {label}
        {optional && <span className="zc-field__optional"> (optional)</span>}
      </label>
      {children({ id: controlId, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error && (
        <p className="zc-field__error" id={errorId}>
          <AlertCircle size={14} aria-hidden="true" style={{ marginTop: 1 }} />
          {error}
        </p>
      )}
      {warningId && (
        <p className="zc-field__warning" id={warningId}>
          <AlertTriangle size={14} aria-hidden="true" style={{ marginTop: 1, flex: "0 0 auto" }} />
          {warning}
        </p>
      )}
      {hint && <p className="zc-field__hint" id={hintId}>{hint}</p>}
    </div>
  );
}

/** Text input. `prefix` shows a fixed symbol such as "£". */
export function Input({ label, hint, error, warning, optional, id, prefix, className, ref, ...rest }) {
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} id={id} className={className}>
      {(a11y) =>
        prefix ? (
          <div className="zc-input-wrap">
            <span className="zc-input-wrap__prefix" aria-hidden="true">{prefix}</span>
            <input ref={ref} className="zc-input zc-input--prefix zc-num" {...a11y} {...rest} />
          </div>
        ) : (
          <input ref={ref} className="zc-input" {...a11y} {...rest} />
        )
      }
    </Field>
  );
}

/** Money input: decimal keyboard on mobile, £ prefix, tabular figures. */
export function MoneyInput({ prefix = "£", ...rest }) {
  return <Input type="text" inputMode="decimal" autoComplete="off" prefix={prefix} {...rest} />;
}

export function Select({ label, hint, error, warning, optional, id, className, children, ref, ...rest }) {
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} id={id} className={className}>
      {(a11y) => (
        <select ref={ref} className="zc-input zc-select" {...a11y} {...rest}>
          {children}
        </select>
      )}
    </Field>
  );
}

export function DateInput(props) {
  return <Input type="date" {...props} />;
}

export function TimeInput(props) {
  return <Input type="time" {...props} />;
}

export function Textarea({ label, hint, error, warning, optional, id, className, ref, ...rest }) {
  return (
    <Field label={label} hint={hint} error={error} warning={warning} optional={optional} id={id} className={className}>
      {(a11y) => <textarea ref={ref} className="zc-input" {...a11y} {...rest} />}
    </Field>
  );
}
