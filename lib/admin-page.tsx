import { redirect } from "next/navigation";
import { requireRole } from "@/lib/authorization";

/** Admin page guard: redirects to sign-in, or returns an access-denied page element. */
export async function adminOrDenied() {
  const access = await requireRole("ADMIN");
  if (access.status === 401) redirect("/login");
  if (!access.user) return { denied: <main className="inner"><h1>Access denied.</h1></main>, user: null };
  return { denied: null, user: access.user };
}
