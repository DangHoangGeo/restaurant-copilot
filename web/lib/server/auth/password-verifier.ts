import "server-only";

import { createClient } from "@supabase/supabase-js";

export function createPasswordVerifierClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    },
  );
}

export async function verifyUserPassword(params: {
  email: string;
  password: string;
}): Promise<boolean> {
  const verifier = createPasswordVerifierClient();
  const { error } = await verifier.auth.signInWithPassword({
    email: params.email,
    password: params.password,
  });

  return !error;
}
