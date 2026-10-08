// UK postcode address search (ZC 150). Type a postcode, tap Find address,
// pick a match. The address box next to it stays as the manual fallback, so
// a failed lookup never blocks the user. Uses the existing Google Maps
// integration through findAddressesByPostcode (injectable for tests).
import { useRef, useState } from "react";
import { AlertCircle, Search } from "lucide-react";
import { Button, Input } from "./ui";
import { findAddressesByPostcode } from "../utils/mapsUtils";
import { searchPostcode } from "../lib/postcode";

/**
 * @param {object} props
 * @param {(option) => void} props.onSelect  called with { address, name, postcode, lat, lng, isArea }
 * @param {() => void} [props.onManual]      "Enter address manually" (focus the address box)
 * @param {(postcode: string) => Promise} [props.lookup]
 * @param {string} [props.label]
 */
export default function PostcodeLookup({ onSelect, onManual, lookup, label = "Postcode", idPrefix = "zc-postcode", initial }) {
  // `initial` lets render tests show a given state; the app never passes it.
  const [postcode, setPostcode] = useState(initial?.postcode || "");
  const [state, setState] = useState(() => ({ status: initial?.status || "idle", options: initial?.options || [], message: initial?.message || "" }));
  const [fieldError, setFieldError] = useState(initial?.fieldError || "");

  // One lookup at a time: a ref, so repeated taps before the next render
  // can't start a second request.
  const inFlight = useRef(false);
  const search = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setState({ status: "searching", options: [], message: "" });
    try {
      const r = await searchPostcode(postcode, lookup || findAddressesByPostcode);
      setPostcode(r.postcode);
      setFieldError(r.fieldError);
      setState({ status: r.status === "invalid" ? "idle" : r.status, options: r.options, message: r.message });
    } finally {
      inFlight.current = false;
    }
  };

  const choose = (o) => {
    onSelect(o);
    setState({ status: "chosen", options: [], message: `Address filled in from ${o.postcode}.` });
  };

  return (
    <div className="zc-postcode">
      <div className="zc-postcode__row">
        <Input
          id={`${idPrefix}-input`}
          label={label}
          value={postcode}
          onChange={(e) => { setPostcode(e.target.value.toUpperCase()); if (fieldError) setFieldError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); search(); } }}
          placeholder="G1 1XX"
          autoComplete="postal-code"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={10}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${idPrefix}-error` : undefined}
          className="zc-postcode__input"
        />
        <Button variant="secondary" onClick={search} loading={state.status === "searching"} disabled={state.status === "searching"} iconLeft={<Search size={18} aria-hidden="true" />} className="zc-postcode__find">
          {state.status === "searching" ? "Finding…" : "Find address"}
        </Button>
      </div>
      {fieldError && (
        <p className="zc-field__error" id={`${idPrefix}-error`} role="alert">
          <AlertCircle size={14} aria-hidden="true" style={{ marginTop: 1 }} />
          {fieldError}
        </p>
      )}

      {state.status === "results" && (
        <div className="zc-postcode__results">
          <p className="zc-field__hint" id={`${idPrefix}-results-label`}>
            {state.options.length === 1 ? "1 match. Tap to use it." : `${state.options.length} matches. Tap one to use it.`}
          </p>
          <ul className="zc-address-list" aria-labelledby={`${idPrefix}-results-label`}>
            {state.options.map((o) => (
              <li key={o.id}>
                <button type="button" className="zc-address-option" onClick={() => choose(o)}>
                  <span className="zc-address-option__title">{o.title}</span>
                  {o.detail && <span className="zc-address-option__detail">{o.detail}</span>}
                </button>
              </li>
            ))}
          </ul>
          <p className="zc-postcode__credit">Powered by Google</p>
        </div>
      )}

      {(state.status === "empty" || state.status === "error") && (
        <div className="zc-postcode__empty" role="alert">
          <p className="zc-field__hint">{state.message}</p>
          {onManual && <Button variant="tertiary" onClick={onManual}>Enter address manually</Button>}
        </div>
      )}

      {state.status === "chosen" && <p className="zc-field__hint" role="status">{state.message}</p>}

      {state.status !== "empty" && state.status !== "error" && onManual && (
        <Button variant="tertiary" size="sm" onClick={onManual} className="zc-postcode__manual">Enter address manually</Button>
      )}
    </div>
  );
}
