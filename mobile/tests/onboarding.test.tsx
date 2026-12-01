// First run setup: shown once to a brand new account, every step can be
// skipped, and what it saves uses the same paths as Settings.
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Onboarding, needsOnboarding } from "@/features/onboarding/Onboarding";
import { renderUi } from "./render";

const profile = { id: "u", tax_region: "rest_of_uk", settings: {} };

describe("needsOnboarding", () => {
  it("only for a new account that hasn't finished or skipped it", () => {
    expect(needsOnboarding(profile, 0, 0)).toBe(true);
    expect(needsOnboarding({ ...profile, settings: { onboarded: true } }, 0, 0)).toBe(false);
    expect(needsOnboarding(profile, 1, 0)).toBe(false); // already has shifts
    expect(needsOnboarding(profile, 0, 1)).toBe(false); // already has an employer
    expect(needsOnboarding(null, 0, 0)).toBe(false);
  });
});

function setup() {
  const addEmployer = jest.fn(async () => null);
  const saveProfile = jest.fn(async () => null);
  const onAddShift = jest.fn();
  const onClose = jest.fn();
  return { addEmployer, saveProfile, onAddShift, onClose };
}

describe("Onboarding", () => {
  it("saves the employer and tax details, then opens Add shift", async () => {
    const h = setup();
    await renderUi(<Onboarding profile={profile} {...h} />);
    await fireEvent.changeText(screen.getByLabelText(/^Employer name/), "Tesco");
    await fireEvent.changeText(screen.getByLabelText(/^Hourly rate/), "12.60");
    await act(async () => {
      await fireEvent.press(screen.getByText("Continue"));
    });
    expect(h.addEmployer).toHaveBeenCalledWith(expect.objectContaining({ name: "Tesco", rate: 12.6 }));
    await fireEvent.press(screen.getByRole("radio", { name: "Scotland" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Plan 4 (Scotland)" }));
    await act(async () => {
      await fireEvent.press(screen.getByText("Continue"));
    });
    expect(h.saveProfile).toHaveBeenCalledWith({ tax_region: "scotland", settingsPatch: { studentLoan: "plan4" } });
    await act(async () => {
      await fireEvent.press(screen.getByText("Add your first shift"));
    });
    expect(h.saveProfile).toHaveBeenLastCalledWith({ settingsPatch: { onboarded: true } });
    await waitFor(() => expect(h.onAddShift).toHaveBeenCalled());
  });

  it("checks the rate the same way as the web", async () => {
    const h = setup();
    await renderUi(<Onboarding profile={profile} {...h} />);
    await fireEvent.changeText(screen.getByLabelText(/^Employer name/), "Tesco");
    await fireEvent.changeText(screen.getByLabelText(/^Hourly rate/), "abc");
    await fireEvent.press(screen.getByText("Continue"));
    expect(screen.getByText("Enter the rate as a number more than £0, like 12.50.")).toBeTruthy();
    expect(h.addEmployer).not.toHaveBeenCalled();
  });

  it("can be skipped all the way, and remembers that", async () => {
    const h = setup();
    await renderUi(<Onboarding profile={profile} {...h} />);
    await fireEvent.press(screen.getByText("Skip"));
    await fireEvent.press(screen.getByText("Skip"));
    await act(async () => {
      await fireEvent.press(screen.getByText("I'll do it later"));
    });
    expect(h.addEmployer).not.toHaveBeenCalled();
    expect(h.saveProfile).toHaveBeenCalledTimes(1);
    expect(h.saveProfile).toHaveBeenCalledWith({ settingsPatch: { onboarded: true } });
    expect(h.onClose).toHaveBeenCalled();
    expect(h.onAddShift).not.toHaveBeenCalled();
  });
});
