import Link from "next/link";
import { signOut } from "@/auth";
import { getCurrentUser } from "@/lib/authorization";

/** Header actions that reflect whether the visitor is signed in. */
export async function HeaderAccount() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return <><Link className="text-link" href="/login">Sign in</Link><Link className="button small" href="/list-your-item">List an item <span>→</span></Link></>;
  const admin = user.roles.some(r => r.role === "ADMIN");
  return <>
    {admin && <Link className="text-link" href="/admin">Admin</Link>}
    <Link className="text-link" href="/dashboard" title={user.email ?? undefined}>{user.name?.split(" ")[0] || "My account"}</Link>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="text-link" type="submit">Sign out</button></form>
    <Link className="button small" href="/dashboard/listings/new">List an item <span>→</span></Link>
  </>;
}
