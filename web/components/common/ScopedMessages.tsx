import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import {
  CLIENT_MESSAGES,
  pickMessages,
  type ClientMessageScope,
} from "@/i18n/client-messages";

/** Gives one area's client components the translations they use, and no others. */
export async function ScopedMessages({
  scope,
  children,
}: {
  scope: ClientMessageScope;
  children: ReactNode;
}) {
  const messages = pickMessages(await getMessages(), CLIENT_MESSAGES[scope]);
  return (
    <NextIntlClientProvider messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}
