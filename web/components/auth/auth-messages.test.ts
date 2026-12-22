/** @jest-environment node */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import en from "@/messages/en/auth.json";
import ja from "@/messages/ja/auth.json";
import vi from "@/messages/vi/auth.json";

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") entries.set(prefix + key, value);
    else
      flatten(value, `${prefix}${key}.`).forEach((text, nested) =>
        entries.set(nested, text),
      );
  }
  return entries;
}

function sources(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [file]
      : [];
  });
}

const locales: Record<string, Map<string, string>> = {
  en: flatten(en as Messages),
  ja: flatten(ja as Messages),
  vi: flatten(vi as Messages),
};
const files = [
  __dirname,
  path.join(__dirname, "../../app/[locale]/(auth)"),
].flatMap(sources);
const used = new Set<string>();
for (const file of files) {
  const source = readFileSync(file, "utf8");
  const scope = source.match(/useTranslations\("auth\.([\w.]+)"\)/)?.[1];
  const add = (key: string) => used.add(scope ? `${scope}.${key}` : key);
  for (const match of source.matchAll(/\bt(?:\.rich)?\(\s*"([\w.]+)"/g))
    add(match[1]);
  for (const match of source.matchAll(
    /\bt\([^"()]*\? "([\w.]+)" : "([\w.]+)"\)/g,
  ))
    [match[1], match[2]].forEach(add);
  // Keys kept in state or returned by auth-errors.ts.
  for (const match of source.matchAll(
    /(?:setErrorKey|refuse)\("([\w.]+)"\)|(?:return|failure =|[?:]) "((?:error|validation)\.[\w.]+|captchaInvalid|otpInvalid)"/g,
  ))
    used.add(match[1] ?? match[2]);
}

describe("auth messages", () => {
  it("finds the keys the pages use", () => {
    expect(used.size).toBeGreaterThan(80);
  });

  it.each(Object.keys(locales))("%s has every key the pages use", (locale) => {
    expect([...used].filter((key) => !locales[locale].has(key))).toEqual([]);
  });

  it("has the same keys, placeholders and tags in every language", () => {
    const marks = (text: string) =>
      [...text.matchAll(/\{(\w+)|<(\w+)>/g)].map((m) => m[1] ?? m[2]).sort();
    for (const locale of ["ja", "vi"]) {
      expect([...locales[locale].keys()].sort()).toEqual(
        [...locales.en.keys()].sort(),
      );
      locales.en.forEach((text, key) => {
        expect([key, marks(locales[locale].get(key) ?? "")]).toEqual([
          key,
          marks(text),
        ]);
      });
    }
  });

  it("does not promise an approval email", () => {
    for (const messages of Object.values(locales)) {
      expect(messages.get("pendingApproval.pendingMessage")).not.toMatch(
        /email|メール/i,
      );
    }
  });
});
