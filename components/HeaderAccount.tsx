import Link from "next/link";
import { signOut } from "@/auth";
import { getCurrentUser } from "@/lib/authorization";
import { adminAlerts } from "@/lib/admin-alerts";
import { prisma } from "@/lib/db";
import { BasketLink } from "@/components/PayShap";

/** Header actions that reflect whether the visitor is signed in, with badges for anything that needs attention. */
export async function HeaderAccount() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return <><BasketLink /><Link className="text-link" href="/login">Sign in</Link><Link className="button small" href="/list-your-item">List an item <span>→</span></Link></>;
  const admin = user.roles.some(r => r.role === "ADMIN");
  const alerts = admin ? await adminAlerts().catch(() => null) : null;
  // Renter: unread replies (info) and bookings/deposits waiting for their payment (warning).
  const [unread, toPay] = await Promise.all([
    prisma.message.count({ where: { userId: user.id, fromStaff: true, readByUserAt: null } }),
    prisma.booking.count({ where: { renterId: user.id, status: "AWAITING_PAYMENT", renterPaidAt: null } }),
  ]).catch(() => [0, 0]);
  const urgent = alerts ? alerts.bookingPaid + alerts.depositPaid : 0;
  return <>
    <BasketLink />
    {alerts && <Link className="text-link" href="/admin" title={alerts.total ? `${alerts.total} thing(s) need your attention${urgent ? `, ${urgent} payment(s) to check` : ""}` : undefined}>Admin{alerts.total > 0 && <span className={`badge${urgent ? "" : " tone-warning"}`}>{alerts.total}</span>}</Link>}
    <Link className="text-link" href="/dashboard" title={toPay ? `${toPay} booking(s) waiting for your payment` : unread ? `${unread} new message(s)` : user.email ?? undefined}>
      {user.name?.split(" ")[0] || "My account"}{toPay + unread > 0 && <span className={`badge ${toPay ? "tone-warning" : "tone-info"}`}>{toPay + unread}</span>}
    </Link>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="text-link" type="submit">Sign out</button></form>
    <Link className="button small" href="/dashboard/listings/new">List an item <span>→</span></Link>
  </>;
}
