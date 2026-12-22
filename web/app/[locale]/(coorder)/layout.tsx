import { ScopedMessages } from "@/components/common/ScopedMessages";

export default function PublicPagesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <ScopedMessages scope="public">{children}</ScopedMessages>;
}
