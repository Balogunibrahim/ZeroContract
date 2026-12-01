// Date and time fields: the phone's pickers, with the shared web formats
// ("YYYY-MM-DD" and 24 hour "HH:MM") going in and out.
import { useState } from "react";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { DateInput, TimeInput } from "@/components/ui";
import { clockFromDate, dateFromClock, dateFromISO, dateLabel, isoFromDate } from "@/components/ui/DateTime";
import { renderUi } from "./render";

describe("date and time conversions", () => {
  it("round trips the shared formats", () => {
    expect(isoFromDate(dateFromISO("2026-12-05")!)).toBe("2026-12-05");
    expect(clockFromDate(dateFromClock("07:05")!)).toBe("07:05");
    expect(dateFromISO("05/12/2026")).toBeNull();
    expect(dateLabel("2026-12-05")).toBe("Sat 5 Dec 2026");
  });
});

function Harness({ initial = "", mode = "date" as "date" | "time" }) {
  const [v, setV] = useState(initial);
  const Input = mode === "date" ? DateInput : TimeInput;
  return <Input label={mode === "date" ? "Payday" : "Start"} value={v} onChange={setV} clearable />;
}

describe("picker fields", () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    jest.restoreAllMocks();
  });

  it("iOS: opens in place, sets the date, closes with Done", async () => {
    Platform.OS = "ios";
    await renderUi(<Harness />);
    await fireEvent.press(screen.getByLabelText("Payday: not set"));
    await act(async () => {
      screen.getByTestId("date-time-picker").props.onValueChange({ type: "set" }, new Date(2026, 11, 5, 12));
    });
    await fireEvent.press(screen.getByText("Done"));
    expect(screen.getByLabelText("Payday: Sat 5 Dec 2026")).toBeTruthy();
    expect(screen.queryByTestId("date-time-picker")).toBeNull();
  });

  it("clears an optional date", async () => {
    await renderUi(<Harness initial="2026-12-05" />);
    await fireEvent.press(screen.getByLabelText("Clear payday"));
    expect(screen.getByLabelText("Payday: not set")).toBeTruthy();
  });

  it("Android: uses the system dialog in 24 hour time", async () => {
    Platform.OS = "android";
    const open = jest.spyOn(DateTimePickerAndroid, "open").mockImplementation((o) => {
      o.onValueChange?.({ type: "set", nativeEvent: { timestamp: 0, utcOffset: 0 } } as never, new Date(2000, 0, 1, 21, 30));
    });
    await renderUi(<Harness mode="time" initial="09:00" />);
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Start: 09:00"));
    });
    expect(open.mock.calls[0]![0]).toMatchObject({ mode: "time", is24Hour: true });
    expect(screen.getByLabelText("Start: 21:30")).toBeTruthy();
  });

  it("Android: a dismissed dialog changes nothing", async () => {
    Platform.OS = "android";
    jest.spyOn(DateTimePickerAndroid, "open").mockImplementation((o) => {
      o.onDismiss?.();
    });
    await renderUi(<Harness mode="time" initial="09:00" />);
    await act(async () => {
      await fireEvent.press(screen.getByLabelText("Start: 09:00"));
    });
    expect(screen.getByLabelText("Start: 09:00")).toBeTruthy();
  });
});
