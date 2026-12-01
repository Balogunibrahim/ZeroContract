// Work calendar: whole weeks on the user's week start, day totals, paydays,
// and a day's shifts below the grid.
import { fireEvent, screen } from "@testing-library/react-native";
import { CalendarView, monthGrid } from "@/features/work/CalendarView";
import type { Shift } from "@/data/DataProvider";
import { renderUi } from "./render";

describe("monthGrid", () => {
  it("fills whole weeks starting on Monday or Sunday", () => {
    const mon = monthGrid(2026, 11, "Mon"); // December 2026 starts on a Tuesday
    expect(mon[0]).toEqual({ day: 30, date: "2026-11-30", inMonth: false });
    expect(mon[1]).toEqual({ day: 1, date: "2026-12-01", inMonth: true });
    expect(mon.length % 7).toBe(0);
    const sun = monthGrid(2026, 11, "Sun");
    expect(sun[2]!.date).toBe("2026-12-01");
    expect(sun.at(-1)!.date).toBe("2027-01-02");
  });
});

const shift = (over: Partial<Shift>): Shift =>
  ({ id: "a", date: "2026-12-03", start: "09:00", end: "17:00", hours: 8, rate: 12.5, earnings: 100, employer: "Acme", paid: false, travelCost: 0, ...over }) as Shift;

describe("CalendarView", () => {
  it("shows day totals and paydays, and lists a tapped day's shifts", async () => {
    const add = jest.fn();
    await renderUi(
      <CalendarView
        shifts={[shift({}), shift({ id: "b", date: "2026-12-10", payday: "2026-12-12", employer: "Bistro" })]}
        today="2026-12-01"
        weekStart="Mon"
        busyId={null}
        onOpen={jest.fn()}
        onTogglePaid={jest.fn()}
        onAdd={add}
      />,
    );
    expect(screen.getByLabelText("£200.00, est. gross")).toBeTruthy();
    expect(screen.getByLabelText(/^Thursday 3 December, 1 shift, £100.00/)).toBeTruthy();
    expect(screen.getByLabelText(/^Saturday 12 December, no shifts, payday/)).toBeTruthy();
    expect(screen.getByText("No shifts on this day.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add a shift"));
    expect(add).toHaveBeenCalledWith("2026-12-01");
    await fireEvent.press(screen.getByLabelText(/^Thursday 10 December/));
    expect(screen.getByText("Bistro")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Next month"));
    expect(screen.getByText("January 2027")).toBeTruthy();
    expect(screen.getByText("Back to this month")).toBeTruthy();
  });
});
