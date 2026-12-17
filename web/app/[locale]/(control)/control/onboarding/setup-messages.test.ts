/** @jest-environment node */
import { readFileSync } from "node:fs";
import path from "node:path";
import en from "@/messages/en/owner/setup.json";
import ja from "@/messages/ja/owner/setup.json";
import vi from "@/messages/vi/owner/setup.json";

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") entries.set(prefix + key, value);
    else flatten(value, `${prefix}${key}.`).forEach((v, k) => entries.set(k, v));
  }
  return entries;
}

const locales = { en, ja, vi } as Record<string, Messages>;
const source = ["control-onboarding-content.tsx", "page.tsx"]
  .map((file) => readFileSync(path.join(__dirname, file), "utf8"))
  .join("\n");

// Literal keys plus the keys the screen builds from its fixed lists.
const usedKeys = new Set<string>([
  ...Array.from(source.matchAll(/\bt\(\s*["']([\w.]+)["']/g), (m) => m[1]),
  ...["company", "brand", "branch", "review"].flatMap((id) => [
    `steps.${id}.label`,
    `steps.${id}.hint`,
  ]),
  ...["JP", "VN", "SG"].map((code) => `countries.${code}`),
  ...["tokyo", "hoChiMinh", "singapore"].map((key) => `timezones.${key}`),
  ...["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"].map(
    (day) => `hours.days.${day}`,
  ),
]);

describe("owner setup messages", () => {
  it("finds the keys the screen uses", () => {
    expect(usedKeys.size).toBeGreaterThan(90);
  });

  it.each(Object.keys(locales))("%s has every key the screen uses", (locale) => {
    const messages = flatten(locales[locale]);
    const missing = [...usedKeys].filter((key) => !messages.has(key));
    expect(missing).toEqual([]);
  });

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
