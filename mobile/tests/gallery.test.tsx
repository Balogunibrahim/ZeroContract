// The development preview renders every component in both themes.
import { screen } from "@testing-library/react-native";
import { ToastProvider } from "@/components/ui";
import { DesignSystemGallery } from "@/app/design-system";
import { renderUi } from "./render";

jest.mock("expo-router", () => ({ Redirect: () => null }));

describe.each(["light", "dark"] as const)("design system preview (%s)", (scheme) => {
  it("renders every section", async () => {
    await renderUi(<ToastProvider><DesignSystemGallery /></ToastProvider>, scheme);
    for (const title of ["Typography", "Buttons", "Cards and money", "Badges and chips", "Forms", "Lists", "Loading", "States", "Overlays"]) {
      expect(screen.getByRole("header", { name: title })).toBeTruthy();
    }
  });
});
