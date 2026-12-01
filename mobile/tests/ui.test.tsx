// Design system components: behaviour and accessibility that screens rely on.
import { StyleSheet, Text } from "react-native";
import { act, fireEvent, screen } from "@testing-library/react-native";
import {
  Badge, Button, Card, Chip, EmptyState, ErrorState, IconButton, Input, ListRow, Metric, Modal, MoneyDisplay, MoneyInput,
  OfflineBanner, Select, Sheet, Skeleton, StatusChip, ToastProvider, useToast, AppText,
} from "@/components/ui";
import { colors } from "@/theme/tokens";
import { renderUi } from "./render";

const flat = (el: { props: { style?: unknown } }) => StyleSheet.flatten(el.props.style as never) as Record<string, unknown>;

describe("Button", () => {
  it("is a button with its label and calls onPress", async () => {
    const onPress = jest.fn();
    await renderUi(<Button onPress={onPress}>Save shift</Button>);
    await fireEvent.press(screen.getByRole("button", { name: "Save shift" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("loading blocks presses and is announced as busy", async () => {
    const onPress = jest.fn();
    await renderUi(<Button loading onPress={onPress}>Saving</Button>);
    const button = screen.getByRole("button", { name: "Saving" });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("disabled blocks presses", async () => {
    const onPress = jest.fn();
    await renderUi(<Button disabled onPress={onPress}>Continue</Button>);
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  it("primary uses the brand accent in light and dark mode", async () => {
    const light = await renderUi(<Button>Go</Button>, "light");
    expect(flat(screen.getByRole("button"))).toMatchObject({ backgroundColor: colors.light.accent });
    await light.unmount();
    await renderUi(<Button>Go</Button>, "dark");
    expect(flat(screen.getByRole("button"))).toMatchObject({ backgroundColor: colors.dark.accent });
  });

  it("meets the 44pt touch target", async () => {
    await renderUi(<Button size="sm">Small</Button>);
    expect(flat(screen.getByRole("button")).minHeight).toBeGreaterThanOrEqual(44);
  });

  it("IconButton takes its accessible name from label", async () => {
    await renderUi(<IconButton label="Close"><Text>x</Text></IconButton>);
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});

describe("Card", () => {
  it("a pressable card is one button", async () => {
    const onPress = jest.fn();
    await renderUi(<Card onPress={onPress} accessibilityLabel="Next shift"><AppText>Tue 9:00</AppText></Card>);
    await fireEvent.press(screen.getByRole("button", { name: "Next shift" }));
    expect(onPress).toHaveBeenCalled();
  });

  it("text inside a hero card switches to the on-hero colour", async () => {
    await renderUi(<Card variant="hero"><AppText>Take home</AppText></Card>);
    expect(flat(screen.getByText("Take home")).color).toBe(colors.light.onHero);
  });
});

describe("Badges and chips", () => {
  it.each([
    ["paid", "Paid"],
    ["overdue", "Overdue"],
    ["estimated", "Estimate"],
    ["plus", "Zero+"],
  ] as const)("status %s says %s in words, not colour alone", async (status, text) => {
    await renderUi(<StatusChip status={status} />);
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("badge shows its text", async () => {
    await renderUi(<Badge tone="info">Info</Badge>);
    expect(screen.getByText("Info")).toBeTruthy();
  });

  it("chip announces whether it is selected", async () => {
    await renderUi(<Chip selected>This week</Chip>);
    expect(screen.getByRole("button", { name: "This week" })).toBeSelected();
  });
});

describe("Form fields", () => {
  it("label, then error read with the field; warnings give way to errors", async () => {
    await renderUi(<Input label="Email" error="Enter an email address." warning="Check this" />);
    expect(screen.getByText("Email")).toBeTruthy();
    expect(screen.getByText("Enter an email address.")).toBeTruthy();
    expect(screen.queryByText("Check this")).toBeNull();
    expect(screen.getByLabelText(/Email\. Error: Enter an email address\./)).toBeTruthy();
  });

  it("shows a warning when there is no error", async () => {
    await renderUi(<Input label="Rate" warning="That's higher than most hourly rates." />);
    expect(screen.getByText("That's higher than most hourly rates.")).toBeTruthy();
  });

  it("money input uses the decimal keypad and a £ prefix", async () => {
    await renderUi(<MoneyInput label="Hourly rate" />);
    expect(screen.getByText("£")).toBeTruthy();
    expect(screen.getByLabelText("Hourly rate").props.keyboardType).toBe("decimal-pad");
  });

  it("typing reaches onChangeText", async () => {
    const onChangeText = jest.fn();
    await renderUi(<Input label="First name" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText("First name"), "Ada");
    expect(onChangeText).toHaveBeenCalledWith("Ada");
  });

  it("select opens a sheet and returns the chosen value", async () => {
    const onChange = jest.fn();
    await renderUi(
      <Select label="Tax region" value={null} onChange={onChange} options={[{ value: "rest_of_uk", label: "England" }, { value: "scotland", label: "Scotland" }]} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Tax region: not chosen" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Scotland" }));
    expect(onChange).toHaveBeenCalledWith("scotland");
  });
});

describe("MoneyDisplay", () => {
  it("formats with the web formatter and speaks the amount", async () => {
    await renderUi(<MoneyDisplay amount={1234.5} size="md" />);
    expect(screen.getByLabelText("£1,234.50")).toBeTruthy();
    expect(screen.getByText("£1,234.50")).toBeTruthy();
  });

  it("an estimate in whole pounds says so, visibly and when spoken", async () => {
    await renderUi(<MoneyDisplay amount={1234.5} estimated wholePounds />);
    expect(screen.getByLabelText("about £1,235, estimate")).toBeTruthy();
    // Visible label; hidden from screen readers because the spoken label already says "estimate".
    expect(screen.getByText("Estimate", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("Estimate")).toBeNull();
  });

  it("negatives carry a true minus sign", async () => {
    await renderUi(<MoneyDisplay amount={-12.4} size="sm" tone="auto" />);
    expect(screen.getByLabelText("−£12.40")).toBeTruthy();
    expect(flat(screen.getByLabelText("−£12.40")).color).toBe(colors.light.danger);
  });

  it("metric reads value and label together", async () => {
    await renderUi(<Metric label="Hours" value="38.5h" />);
    expect(screen.getByLabelText("38.5h, Hours")).toBeTruthy();
  });
});

describe("Rows, states and loading", () => {
  it("list row is a button with its value", async () => {
    await renderUi(<ListRow title="Appearance" value="System" onPress={() => {}} />);
    expect(screen.getByRole("button", { name: "Appearance, System" })).toBeTruthy();
  });

  it("empty state says what to do next", async () => {
    await renderUi(<EmptyState title="Add your first shift" description="Log a shift to see what you've earned." />);
    expect(screen.getByRole("header", { name: "Add your first shift" })).toBeTruthy();
  });

  it("error state tells the user they are offline and offers a retry", async () => {
    const onRetry = jest.fn();
    await renderUi(<ErrorState offline onRetry={onRetry} />);
    expect(screen.getByText("You're offline. Connect to the internet, then try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("while retrying, the button says so and is busy", async () => {
    await renderUi(<ErrorState retrying onRetry={() => {}} />);
    expect(screen.getByRole("button", { name: "Trying again" })).toBeBusy();
  });

  it("offline banner makes no promise about saving offline until Phase 6", async () => {
    await renderUi(<OfflineBanner />);
    expect(screen.getByText("No internet connection.")).toBeTruthy();
    expect(screen.queryByText(/saved on this device/)).toBeNull();
  });

  it("skeletons are hidden from screen readers", async () => {
    const { toJSON } = await renderUi(<Skeleton variant="text" lines={3} />);
    expect(JSON.stringify(toJSON())).toContain('"accessibilityElementsHidden":true');
  });
});

describe("Overlays", () => {
  it("modal shows its title and closes from the close button", async () => {
    const onClose = jest.fn();
    await renderUi(<Modal open onClose={onClose} title="Delete this shift?" description="This can't be undone." />);
    expect(screen.getByRole("header", { name: "Delete this shift?" })).toBeTruthy();
    await fireEvent.press(screen.getAllByRole("button", { name: "Close" }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it("a non dismissible sheet has no close button", async () => {
    await renderUi(<Sheet open onClose={() => {}} title="Finish setting up" dismissible={false} />);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("closed overlays render nothing", async () => {
    await renderUi(<Modal open={false} onClose={() => {}} title="Hidden" />);
    expect(screen.queryByText("Hidden")).toBeNull();
  });

  it("toasts appear, then leave after their time", async () => {
    jest.useFakeTimers();
    function Trigger() {
      const toast = useToast();
      return <Button onPress={() => toast.show("Shift saved", { tone: "success" })}>Save</Button>;
    }
    await renderUi(<ToastProvider><Trigger /></ToastProvider>);
    await fireEvent.press(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Shift saved")).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(5100); });
    expect(screen.queryByText("Shift saved")).toBeNull();
    jest.useRealTimers();
  });
});

describe("money parts on Hermes", () => {
  // Hermes on iOS has Intl.NumberFormat but no formatToParts (Phase 5 crash).
  const { moneyParts } = jest.requireActual("@/components/ui/Money") as typeof import("@/components/ui/Money");
  const real = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const hermes = { format: (n: number) => real.format(n) };

  it.each([0, 5, 1234.5, 1234567.89])("splits %p the same way without formatToParts", (n) => {
    expect(moneyParts(hermes, n)).toEqual(moneyParts(real, n));
  });

  it("handles a symbol after the number", () => {
    expect(moneyParts({ format: () => "12,50 €".replace(",", ".") }, 12.5)).toEqual({ symbol: "€", whole: "12", pence: ".50" });
  });
});

describe("metric rows at large text sizes", () => {
  const RN = jest.requireActual("react-native") as typeof import("react-native");
  afterEach(() => jest.restoreAllMocks());
  it.each([
    [1, "row"],
    [1.5, "column"],
  ])("font scale %p lays metrics out as a %s", async (fontScale, direction) => {
    jest.spyOn(RN, "useWindowDimensions").mockReturnValue({ width: 390, height: 844, scale: 3, fontScale });
    const { MetricRow, Metric } = jest.requireActual("@/components/ui") as typeof import("@/components/ui");
    const { renderUi } = jest.requireActual("./render") as typeof import("./render");
    const view = await renderUi(
      <MetricRow>
        <Metric label="Earned" value="£1,234.56" />
        <Metric label="Hours" value="40h" />
      </MetricRow>,
    );
    const flat = RN.StyleSheet.flatten(view.getByTestId("metric-row").props.style) as { flexDirection?: string };
    expect(flat.flexDirection ?? "column").toBe(direction);
  });
});

describe("large money figures on iOS", () => {
  it("are separate texts on a baseline with room above the digits", async () => {
    const RN = jest.requireActual("react-native") as typeof import("react-native");
    const { MoneyDisplay } = jest.requireActual("@/components/ui") as typeof import("@/components/ui");
    const { renderUi } = jest.requireActual("./render") as typeof import("./render");
    const view = await renderUi(<MoneyDisplay amount={116.25} size="xl" />);
    const figure = view.getByLabelText("£116.25");
    expect(RN.StyleSheet.flatten(figure.props.style)).toMatchObject({ flexDirection: "row", alignItems: "baseline" });
    const whole = view.getByText("116");
    const flat = RN.StyleSheet.flatten(whole.props.style) as { fontSize: number; lineHeight: number };
    expect(flat.lineHeight).toBeGreaterThanOrEqual(flat.fontSize * 1.25);
  });
});
