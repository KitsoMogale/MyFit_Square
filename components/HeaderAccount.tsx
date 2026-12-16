import Link from "next/link";
import { signOut } from "@/auth";
import { getCurrentUser } from "@/lib/authorization";
import { adminAlerts } from "@/lib/admin-alerts";

/** Header actions that reflect whether the visitor is signed in. */
export async function HeaderAccount() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return <><Link className="text-link" href="/login">Sign in</Link><Link className="button small" href="/list-your-item">List an item <span>→</span></Link></>;
  const admin = user.roles.some(r => r.role === "ADMIN");
  const alerts = admin ? (await adminAlerts().catch(() => null))?.total ?? 0 : 0;
  return <>
    {admin && <Link className="text-link" href="/admin" title={alerts ? `${alerts} thing(s) need your attention` : undefined}>Admin{alerts > 0 && <span className="badge">{alerts}</span>}</Link>}
    <Link className="text-link" href="/dashboard" title={user.email ?? undefined}>{user.name?.split(" ")[0] || "My account"}</Link>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="text-link" type="submit">Sign out</button></form>
    <Link className="button small" href="/dashboard/listings/new">List an item <span>→</span></Link>
  </>;
}
