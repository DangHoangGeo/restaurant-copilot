jest.mock("next/navigation", () => ({ usePathname: jest.fn() }));
jest.mock("next-themes", () => ({ ThemeProvider: jest.fn() }));
import { isAlwaysDark } from "./AppTheme";

describe("which areas are always dark", () => {
  it.each(["/vi/control", "/ja/control/finance", "/en/control/profile"])(
    "%s is",
    (path) => expect(isAlwaysDark(path)).toBe(true),
  );
  it.each([
    "/vi",
    "/vi/login",
    "/ja/branch/orders",
    "/vi/menu",
    "/vi/controls",
    null,
  ])("%s follows the device", (path) => expect(isAlwaysDark(path)).toBe(false));
});
