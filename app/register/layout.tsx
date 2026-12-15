import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";

// Already signed in: skip the sign-in screens.
export default async function SignedOutOnly({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser().catch(() => null)) redirect("/dashboard");
  return children;
}
