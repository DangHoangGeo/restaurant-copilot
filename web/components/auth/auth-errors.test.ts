import {
  signInErrorKey,
  signUpErrorKey,
  signUpFieldErrorKey,
  suggestSubdomain,
  twoFactorErrorKey,
} from "./auth-errors";

it.each([
  [400, "captchaInvalid"],
  [401, "error.login"],
  [403, "error.accessRefused"],
  [429, "error.tooManyAttempts"],
  [500, "error.unavailable"],
  [503, "error.unavailable"],
])("explains sign-in status %i", (status, key) => {
  expect(signInErrorKey(status)).toBe(key);
});

it("separates a wrong code from an expired sign-in", () => {
  expect(twoFactorErrorKey(401, "Invalid code")).toBe("otpInvalid");
  expect(twoFactorErrorKey(401, "Two-factor session expired")).toBe(
    "error.twoFactorExpired",
  );
  expect(twoFactorErrorKey(429, "Too many")).toBe("error.tooManyAttempts");
});

it("names what to change after a refused registration", () => {
  expect(signUpErrorKey(409, "Subdomain already taken")).toBe(
    "validation.subdomainNotAvailable",
  );
  expect(
    signUpErrorKey(
      400,
      "A user with this email address has already been registered",
    ),
  ).toBe("validation.emailAlreadyExists");
  expect(signUpErrorKey(400, "CAPTCHA verification failed")).toBe(
    "captchaInvalid",
  );
  expect(signUpErrorKey(500, "Restaurant creation failed")).toBe(
    "validation.serverError",
  );
});

it("explains a weak password by its first problem", () => {
  const values = { name: "", subdomain: "", password: "short" };
  expect(signUpFieldErrorKey("password", values)).toBe(
    "validation.passwordTooShort",
  );
  expect(
    signUpFieldErrorKey("password", { ...values, password: "longenough" }),
  ).toBe("validation.passwordRequirements");
});

it.each([
  ["Phở Tokyo", "pho-tokyo"],
  ["Quán Đà Nẵng 2", "quan-da-nang-2"],
  ["フォー東京", ""],
  ["  Bếp  Nhà!  ", "bep-nha"],
])("suggests an address for %s", (name, address) => {
  expect(suggestSubdomain(name)).toBe(address);
});
