// Repository paths for tests that read source files, on every OS.
// `new URL(..., import.meta.url).pathname` is not a file path on Windows: it
// keeps the leading slash and the %20 escapes, so join() produced paths like
// C:\C:\Users\...\shift%20tracker\src. fileURLToPath() returns a real path.
// Relative paths are returned with forward slashes so tests can compare them
// with lists such as "src/services/authService.js" on Windows too.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const fromRoot = (...parts) => join(ROOT, ...parts);
export const toPosix = (p) => p.split(sep).join("/");
export const relFromRoot = (p) => toPosix(relative(ROOT, p));
// Git for Windows checks text files out with CRLF by default; tests that match
// line structure read files with LF endings.
export const readText = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
