/** @jest-environment node */
import { readFileSync } from "node:fs";
import path from "node:path";
import en from "@/messages/en/owner/setup.json";
import ja from "@/messages/ja/owner/setup.json";
import vi from "@/messages/vi/owner/setup.json";
import { OPENING_HOURS_DAYS } from "@/lib/utils/opening-hours";
import { PROBLEM_KEYS, SETUP_STEPS, TEXT_KINDS } from "./setup-form";

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") entries.set(prefix + key, value);
    else
      flatten(value, `${prefix}${key}.`).forEach((v, k) => entries.set(k, v));
  }
  return entries;
}

const locales = { en, ja, vi } as Record<string, Messages>;
const FILES = [
  "brand-step.tsx",
  "control-onboarding-content.tsx",
  "page.tsx",
  "../../../(restaurant)/branch/onboarding/page.tsx",
  "setup-fields.tsx",
  "setup-steps.tsx",
];
const source = FILES.map((file) =>
  readFileSync(path.join(__dirname, file), "utf8"),
).join("\n");

const under = (prefix: string, keys: readonly string[]) =>
  keys.map((key) => `${prefix}.${key}`);

// Literal keys plus the keys the screen builds from its fixed lists.
const usedKeys = new Set<string>([
  ...Array.from(source.matchAll(/\bt\(\s*["']([\w.]+)["']/g), (m) => m[1]),
  ...SETUP_STEPS.flatMap((id) =>
    under(`steps.${id}`, ["label", "title", "hint"]),
  ),
  ...under("text", TEXT_KINDS),
  ...under("problems", PROBLEM_KEYS),
  ...under("countries", ["JP", "VN", "SG"]),
  ...under("currencies", ["JPY", "VND", "SGD", "USD"]),
  ...under("timezones", ["tokyo", "hoChiMinh", "singapore"]),
  ...under("hours.days", OPENING_HOURS_DAYS),
  ...under("draft", ["none", "saving", "saved", "off"]),
  ...under("failures", ["expired", "denied", "invalid", "unconfirmed"]),
  ...under("actions", ["next", "finish"]),
]);

describe("owner setup messages", () => {
  it("finds the keys the screen uses", () => {
    expect(usedKeys.size).toBeGreaterThan(90);
  });

  it.each(Object.keys(locales))(
    "%s has every key the screen uses",
    (locale) => {
      const messages = flatten(locales[locale]);
      const missing = [...usedKeys].filter((key) => !messages.has(key));
      expect(missing).toEqual([]);
    },
  );

  it.each(Object.keys(locales))(
    "%s has no key the screen stopped using",
    (locale) => {
      expect(
        [...flatten(locales[locale]).keys()].filter(
          (key) => !usedKeys.has(key),
        ),
      ).toEqual([]);
    },
  );

  it("has the same keys and placeholders in every language", () => {
    const english = flatten(locales.en);
    for (const locale of ["ja", "vi"]) {
      const other = flatten(locales[locale]);
      expect([...other.keys()].sort()).toEqual([...english.keys()].sort());
      english.forEach((text, key) => {
        const names = (value: string) =>
          [...value.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
        expect([key, names(other.get(key) ?? "")]).toEqual([key, names(text)]);
      });
    }
  });
});
