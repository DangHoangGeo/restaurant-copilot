import type { AbstractIntlMessages } from "next-intl";

/**
 * The translations each area sends to the browser. Server components can use
 * every namespace; only these reach the page, so a guest's phone does not
 * download the owner, finance and platform text. `client-messages.test.ts`
 * walks each area's imports and fails when a namespace is missing here.
 */
export const CLIENT_MESSAGES = {
  shell: ["common"],
  landing: ["common", "landing", "customer.home", "owner.homepage"],
  auth: ["common", "auth"],
  public: ["common", "discover", "legal"],
  platform: ["common", "platform"],
  customer: [
    "common",
    "customer.booking",
    "customer.cart",
    "customer.home",
    "customer.menu",
    "customer.orderHistory",
    "customer.session",
  ],
  control: ["common", "auth", "owner"],
  branch: ["common", "auth", "owner"],
} as const satisfies Record<string, readonly string[]>;

export type ClientMessageScope = keyof typeof CLIENT_MESSAGES;

/** Copies the listed namespaces, such as `common` or `customer.menu`. */
export function pickMessages(
  messages: AbstractIntlMessages,
  namespaces: readonly string[],
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const namespace of namespaces) {
    const [area, section] = namespace.split(".");
    const source = messages[area];
    if (source === undefined || typeof source === "string") continue;
    if (!section) {
      picked[area] = source;
      continue;
    }
    const value = source[section];
    if (value === undefined) continue;
    const target = picked[area];
    picked[area] = {
      ...(typeof target === "object" ? target : {}),
      [section]: value,
    };
  }
  return picked;
}
