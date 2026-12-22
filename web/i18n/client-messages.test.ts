/** @jest-environment node */
import path from "node:path";
import {
  CLIENT_MESSAGES,
  pickMessages,
  type ClientMessageScope,
} from "./client-messages";
import { namespaceUsage } from "./namespace-usage";

const root = path.join(__dirname, "..");
const areas: Array<[ClientMessageScope, string[]]> = [
  [
    "shell",
    ["app/providers.tsx", "app/[locale]/layout.tsx", "app/[locale]/404"],
  ],
  ["landing", ["app/[locale]/page.tsx"]],
  ["auth", ["app/[locale]/(auth)"]],
  [
    "public",
    [
      "app/[locale]/(coorder)/discover",
      "app/[locale]/(coorder)/privacy",
      "app/[locale]/(coorder)/terms",
    ],
  ],
  ["platform", ["app/[locale]/(coorder)/platform"]],
  ["customer", ["app/[locale]/(restaurant)/(customer)"]],
  ["control", ["app/[locale]/(control)"]],
  ["branch", ["app/[locale]/(restaurant)/branch"]],
];

describe("client messages", () => {
  it.each(areas)(
    "sends %s every namespace its components use",
    (scope, entries) => {
      const { namespaces, unresolved } = namespaceUsage(root, entries);
      expect(unresolved).toEqual([]);
      const sent = CLIENT_MESSAGES[scope] as readonly string[];
      const missing = [...namespaces].filter(
        ([used]) =>
          !sent.some(
            (namespace) =>
              used === namespace || used.startsWith(`${namespace}.`),
          ),
      );
      expect(missing).toEqual([]);
    },
  );

  it("never sends owner or platform text to guests", () => {
    const sent = CLIENT_MESSAGES.customer as readonly string[];
    expect(
      sent.filter((namespace) =>
        /^(owner|platform|serviceAdmin)/.test(namespace),
      ),
    ).toEqual([]);
  });

  it("copies whole areas and single sections without touching the source", () => {
    const messages = {
      common: { ok: "OK" },
      customer: { menu: { a: "1" }, cart: { b: "2" }, home: { c: "3" } },
      owner: { x: "y" },
    };
    const before = JSON.stringify(messages);
    expect(
      pickMessages(messages, [
        "common",
        "customer.menu",
        "customer.cart",
        "customer.none",
        "none",
      ]),
    ).toEqual({
      common: { ok: "OK" },
      customer: { menu: { a: "1" }, cart: { b: "2" } },
    });
    expect(JSON.stringify(messages)).toBe(before);
  });
});
