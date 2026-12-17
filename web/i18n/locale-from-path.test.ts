/** @jest-environment node */
import { localeFromPathname } from "./locale-from-path";

describe("localeFromPathname", () => {
  it.each([
    ["/vi/control/onboarding", "vi"],
    ["/ja/branch", "ja"],
    ["/en/login", "en"],
    ["/vi", "vi"],
    ["/vi/", "vi"],
    ["/vi/api/v1/customer/session/create", "vi"],
  ])("reads %s as %s", (pathname, locale) => {
    expect(localeFromPathname(pathname)).toBe(locale);
  });

  it.each(["/", "", "/control", "/video", "/vin/control", "/VI/control", "/api/v1/x"])(
    "finds no locale in %s",
    (pathname) => {
      expect(localeFromPathname(pathname)).toBeNull();
    },
  );
});
