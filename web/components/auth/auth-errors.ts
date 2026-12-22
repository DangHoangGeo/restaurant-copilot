/**
 * Message keys under `auth` for a refused request. The handlers answer in
 * English for logs and older clients, so pages show these instead.
 */
export function signInErrorKey(status: number): string {
  if (status === 400) return "captchaInvalid";
  if (status === 401) return "error.login";
  if (status === 403) return "error.accessRefused";
  if (status === 404) return "error.accountIncomplete";
  if (status === 429) return "error.tooManyAttempts";
  return "error.unavailable";
}

export function twoFactorErrorKey(status: number, message: string): string {
  if (status === 401 && /expired|session|token/i.test(message))
    return "error.twoFactorExpired";
  if (status === 400 || status === 401) return "otpInvalid";
  return signInErrorKey(status);
}

export function signUpErrorKey(status: number, message: string): string {
  if (/subdomain already taken/i.test(message))
    return "validation.subdomainNotAvailable";
  if (/already.*(registered|exists)/i.test(message))
    return "validation.emailAlreadyExists";
  if (/captcha/i.test(message)) return "captchaInvalid";
  if (status === 429) return "error.tooManyAttempts";
  if (status === 400) return "validation.formInvalid";
  return "validation.serverError";
}

interface SignupValues {
  name: string;
  subdomain: string;
  password: string;
}

/** Names the first problem of a signup field in the page's language. */
export function signUpFieldErrorKey(
  field: string,
  values: SignupValues,
): string {
  switch (field) {
    case "name":
      return values.name ? "validation.nameTooLong" : "validation.nameRequired";
    case "subdomain":
      return "validation.subdomainInvalid";
    case "email":
      return "validation.emailInvalid";
    case "password":
      return values.password.length < 8
        ? "validation.passwordTooShort"
        : "validation.passwordRequirements";
    case "confirmPassword":
      return "validation.passwordMismatch";
    case "policyAgreement":
      return "validation.policyAgreementRequired";
    default:
      return "validation.formInvalid";
  }
}

/** Turns “Phở Tokyo” into `pho-tokyo`. Empty when no Latin letters remain. */
export function suggestSubdomain(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/, "");
}
