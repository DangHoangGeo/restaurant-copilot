import { AuthShell } from "@/components/auth/AuthShell";
import { ScopedMessages } from "@/components/common/ScopedMessages";

export default function AuthPageLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ScopedMessages scope="auth">
      <AuthShell>{children}</AuthShell>
    </ScopedMessages>
  );
}
