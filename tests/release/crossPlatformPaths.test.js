// Tests and scripts must build file paths that work on Windows as well as in
// CI. URL.pathname kept a leading slash and %20 escapes, which turned the
// project folder into C:\C:\Users\...\shift%20tracker\src on Windows.
import { describe, it, expect } from "vitest";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, win32 } from "node:path";
import { fileURLToPath } from "node:url";
import { ROOT, fromRoot, relFromRoot, readText } from "../helpers/paths.js";

const WIN_FILE = "file:///C:/Users/Speco/Downloads/shift%20tracker/tests/client/x.test.js";

describe("repository paths", () => {
  it("URL.pathname is not a Windows path, fileURLToPath is", () => {
    const url = new URL("../../", WIN_FILE);
    expect(win32.resolve("C:\\", win32.join(url.pathname, "src"))).toBe("C:\\C:\\Users\\Speco\\Downloads\\shift%20tracker\\src");
    expect(win32.join(fileURLToPath(url, { windows: true }), "src")).toBe("C:\\Users\\Speco\\Downloads\\shift tracker\\src");
  });

  it("the helper points at the repository and returns forward slash relative paths", () => {
    expect(existsSync(fromRoot("package.json"))).toBe(true);
    expect(relFromRoot(join(ROOT, "src", "App.jsx"))).toBe("src/App.jsx");
  });

  it("readText gives LF line endings whatever the checkout uses", () => {
    expect(readText(fromRoot("package.json"))).not.toMatch(/\r/);
  });

  it("no test or script builds a path from URL.pathname", () => {
    const files = (dir) => readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? (n === "node_modules" ? [] : files(p)) : /\.(m?js|jsx)$/.test(n) ? [p] : [];
    });
    const hits = [...files(fromRoot("tests")), ...files(fromRoot("scripts"))]
      .filter((p) => !p.endsWith("paths.js") && !p.endsWith("crossPlatformPaths.test.js"))
      .filter((p) => /import\.meta\.url\)\.pathname/.test(readFileSync(p, "utf8")))
      .map(relFromRoot);
    expect(hits).toEqual([]);
  });
});
