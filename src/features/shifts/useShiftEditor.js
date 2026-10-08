// Adding, editing and acting on shifts (ZC 010: moved from App.jsx). Owns
// the add/edit form and the details sheet; changes go through useShiftData.
import { useState } from "react";
import { newId } from "../../lib/ids";
import { ERROR_MS } from "../../app/useNotice";

// A change went through but the list couldn't reload (ZC 014).
export const REFRESH_ERROR = "Couldn't refresh your shifts. Your change was saved; check your connection.";
// ZC 121: a new shift saved on the device while offline.
export const QUEUED = "Saved on this device. It will upload when you're back online.";

export function useShiftEditor({ shiftData, employers, addEmployer, notify }) {
  const [showForm, setShowForm] = useState(false);
  const [editingShift, setEditingShift] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // ZC 061: the shift whose details sheet is open (by id, so it refreshes after saves).
  const [detailId, setDetailId] = useState(null);
  const [detailBusy, setDetailBusy] = useState(false);

  const openAdd = () => {
    setEditingShift(null);
    setSaveError("");
    setShowForm(true);
  };
  const openEdit = (s) => {
    setDetailId(null);
    setEditingShift(s);
    setShowForm(true);
  };
  const closeForm = () => {
    setShowForm(false);
    setEditingShift(null);
    setSaveError("");
  };

  const save = async (form) => {
    if (!form.date || !form.rate) {
      setSaveError("Date and hourly rate are required.");
      return;
    }
    setSaving(true);
    setSaveError("");
    try {
      const { row, error, refreshError, queued } = editingShift
        ? await shiftData.update(editingShift.id, form)
        : await shiftData.create(form);
      if (error) throw new Error(error);
      if (queued) notify(QUEUED);
      else if (refreshError) notify(REFRESH_ERROR, ERROR_MS, refreshAction);

      // Always remember the employer so it can be reused next time.
      const empName = row.employer;
      const empRate = row.rate;
      if (empName && empRate > 0 && !employers.some((e) => e.name.toLowerCase() === empName.toLowerCase())) {
        try { await addEmployer({ id: newId(), name: empName, rate: empRate }); } catch { /* non-fatal: the shift is saved; the employer can be added next time */ }
      }
      closeForm();
    } catch {
      setSaveError("Couldn't save your shift. Check your connection and try again.");
    }
    setSaving(false);
  };

  // Resolves once the shift is gone from the list (ZC 131: callers keep their
  // confirm button busy until then). Returns the error message, or null.
  // ZC 132: failures offer a retry in the toast.
  const refreshAction = { label: "Refresh", run: () => shiftData.refresh() };
  const remove = async (id) => {
    const { error, refreshError } = await shiftData.remove(id);
    if (error) notify(error, ERROR_MS, { label: "Try again", run: () => remove(id) });
    else if (refreshError) notify(REFRESH_ERROR, ERROR_MS, refreshAction);
    return error || null;
  };

  const togglePaid = async (s) => {
    const { error, refreshError } = await shiftData.setPaid(s.id, !s.paid);
    if (error) notify(error, ERROR_MS, { label: "Try again", run: () => togglePaid(s) });
    else if (refreshError) notify(REFRESH_ERROR, ERROR_MS, refreshAction);
  };

  // ZC 082: mark the shifts a matching payslip covers as paid, in one update.
  // Returns true when saved; the payslip checker shows its own message on false.
  const markPaid = async (ids) => {
    const { error } = await shiftData.markPaid(ids);
    return !error;
  };

  return {
    form: { open: showForm, editingShift, saving, saveError },
    openAdd, openEdit, closeForm, save,
    details: {
      id: detailId,
      busy: detailBusy,
      open: (s) => setDetailId(s.id),
      close: () => setDetailId(null),
      togglePaid: async (s) => { setDetailBusy(true); await togglePaid(s); setDetailBusy(false); },
      // Keep the sheet open, with the button busy, until the delete is done;
      // on failure it stays open so the user can try again.
      remove: async (s) => {
        setDetailBusy(true);
        const error = await remove(s.id);
        setDetailBusy(false);
        if (!error) setDetailId(null);
      },
    },
    remove, togglePaid, markPaid,
  };
}
