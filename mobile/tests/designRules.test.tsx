// Rules the design system keeps, checked across the source.
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { AccessibilityInfo, KeyboardAvoidingView, Platform } from "react-native";
import { AppText, Input, Screen, Sheet } from "@/components/ui";
import { renderUi } from "./render";

const SRC = join(__dirname, "../src");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
const code = (p: string) => readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

it("never sets fontWeight: each weight is its own font family (Android can't synthesise them)", () => {
  const hits = files(SRC).filter((p) => /fontWeight\s*:/.test(code(p))).map((p) => relative(SRC, p));
  expect(hits).toEqual([]);
});

it("design system components take colours from tokens, never literals", () => {
  const hits = files(join(SRC, "components/ui"))
    .filter((p) => /["'](#[0-9a-fA-F]{3,8}|rgba?\()/.test(code(p)))
    .map((p) => relative(SRC, p));
  expect(hits).toEqual([]);
});

describe.each(["ios", "android"] as const)("keyboard on %s", (os) => {
  beforeEach(() => jest.replaceProperty(Platform, "OS", os));
  afterEach(() => jest.restoreAllMocks());

  it("screens and sheets move above the keyboard (Android is edge to edge, the window does not resize)", async () => {
    const behaviours: unknown[] = [];
    const render = KeyboardAvoidingView.prototype.render;
    jest.spyOn(KeyboardAvoidingView.prototype, "render").mockImplementation(function (this: KeyboardAvoidingView) {
      behaviours.push(this.props.behavior);
      return render.call(this);
    });
    await renderUi(
      <Screen>
        <AppText>Form</AppText>
        <Sheet open onClose={() => {}} title="Sheet"><AppText>Body</AppText></Sheet>
      </Screen>,
    );
    expect(behaviours.length).toBeGreaterThanOrEqual(2); // the screen and the sheet
    expect(new Set(behaviours)).toEqual(new Set(["padding"]));
  });

  it(os === "ios" ? "VoiceOver hears a new field error" : "TalkBack uses the live region, with no double announcement", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    announce.mockClear(); // a spy from an earlier test may still be in place
    await renderUi(<Input label="Email" error="Enter an email address." />);
    if (os === "ios") expect(announce).toHaveBeenCalledWith("Email: Enter an email address.");
    else expect(announce).not.toHaveBeenCalled();
  });
});
