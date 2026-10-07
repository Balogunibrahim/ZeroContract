// A pending (offline) shift as an enriched shift, for display only (ZC 121).
// Same model and finance engine as saved shifts; nothing calculated here.
import { shiftToRow, rowToShift } from "../../services/shiftService";
import { enrichShifts } from "../../lib/finance/shifts";

export function pendingAsShift(item) {
  return enrichShifts([rowToShift({ id: item.id, ...shiftToRow(item.form, item.userId) })])[0];
}
