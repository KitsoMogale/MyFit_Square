import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { expireUnpaid } from "@/lib/booking/expiry";
import { rand } from "@/lib/payshap";
import { Notice } from "@/components/Status";
import { signOut } from "@/auth";

export const dynamic = "force-dynamic";
const when = (d: Date) => new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(d);

export default async function Dashboard() {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  await expireUnpaid();
  const since = new Date(Date.now() - 7 * 864e5);
  const [unread, bookings, deposit, pendingDeposit] = await Promise.all([
    prisma.message.count({ where: { userId: user.id, fromStaff: true, readByUserAt: null } }),
    prisma.booking.findMany({ where: { renterId: user.id, OR: [{ status: { in: ["AWAITING_PAYMENT", "AWAITING_SECURITY_REVIEW", "PAID_CONFIRMED", "RETURNED"] } }, { status: { in: ["EXPIRED", "CANCELLED"] }, updatedAt: { gte: since } }] }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, reference: true, status: true, paymentDueAt: true, renterPaidAt: true, startDate: true, cancelReason: true } }),
    prisma.securityDeposit.findFirst({ where: { renterId: user.id, provider: "PAYSHAP", status: "VERIFIED" }, orderBy: { amountCents: "desc" }, select: { amountCents: true } }),
    prisma.securityDeposit.findFirst({ where: { renterId: user.id, provider: "PAYSHAP", status: "PENDING" }, select: { providerReference: true, renterPaidAt: true } }),
  ]);
  const isAdmin = user.roles.some(r => r.role === "ADMIN");
  const day = (d: Date) => d.toISOString().slice(0, 10);

  // Most important first: things the renter must do (amber), problems (red), then updates (blue/green).
  const todo: { tone: "danger" | "warning" | "info" | "success"; body: React.ReactNode }[] = [];
  for (const b of bookings) {
    const link = <Link className="inline-link" href={`/dashboard/rentals/${b.id}`}>{b.reference} →</Link>;
    if (b.status === "AWAITING_PAYMENT" && !b.renterPaidAt) todo.push({ tone: "warning", body: <><strong>Pay for your booking</strong>{b.paymentDueAt ? ` by ${when(b.paymentDueAt)}` : ""}. {link}</> });
    else if (b.status === "AWAITING_PAYMENT") todo.push({ tone: "info", body: <>We&apos;re checking your payment for {b.reference}. {link}</> });
    else if (b.status === "EXPIRED" || b.status === "CANCELLED") todo.push({ tone: "danger", body: <>Booking {b.reference} {b.status === "EXPIRED" ? "expired (not paid in time)" : "was cancelled"}{b.cancelReason && b.status === "CANCELLED" ? `: ${b.cancelReason}` : ""}. {link}</> });
    else if (b.status === "AWAITING_SECURITY_REVIEW") todo.push({ tone: "info", body: <>We&apos;re reviewing your security item for {b.reference}. {link}</> });
    else if (b.status === "PAID_CONFIRMED") todo.push({ tone: "success", body: <><strong>Confirmed</strong> for {day(b.startDate)}. {link}</> });
    else if (b.status === "RETURNED") todo.push({ tone: "info", body: <>Thanks for returning {b.reference}; it&apos;s being inspected. {link}</> });
  }
  if (pendingDeposit && !pendingDeposit.renterPaidAt) todo.unshift({ tone: "warning", body: <><strong>Pay your deposit</strong> {pendingDeposit.providerReference}. <Link className="inline-link" href="/deposits">Pay now →</Link></> });
  if (unread) todo.push({ tone: "info", body: <>You have <strong>{unread} new message{unread > 1 ? "s" : ""}</strong>. <Link className="inline-link" href="/dashboard/messages">Read →</Link></> });
  const order = { warning: 0, danger: 1, info: 2, success: 3 };
  todo.sort((a, b) => order[a.tone] - order[b.tone]);

  return <main className="inner"><div className="eyebrow"><span /> YOUR ACCOUNT</div><h1>Welcome, <em>{user.name || "there"}.</em></h1>
    {todo.length ? <ul className="todo-list">{todo.map((t, i) => <li key={i}><Notice tone={t.tone}>{t.body}</Notice></li>)}</ul>
      : <Notice tone="neutral">Nothing needs your attention. <Link className="inline-link" href="/explore">Find something to rent →</Link></Notice>}
    <div className="info-grid">
      <article><h2>Rentals</h2><p>Your bookings and their status.</p><Link className="button" href="/dashboard/rentals">Your rentals →</Link></article>
      <article><h2>Deposit</h2><p>{deposit ? `${rand(deposit.amountCents)} available for bookings with delivery.` : "No deposit yet. You need one for delivery, or leave an item as security."}</p><Link className="button" href="/deposits">Your deposit →</Link></article>
      <article><h2>Messages</h2><p>{unread ? `${unread} new` : "Talk to the MyFit Square team."}</p><Link className="button" href="/dashboard/messages">Messages →</Link></article>
      <article><h2>Listings</h2><p>Items you share with others.</p><Link className="button" href="/dashboard/listings">Your listings →</Link></article>
      {isAdmin && <article><h2>Admin</h2><p>Payments, bookings and reviews.</p><Link className="button" href="/admin">Admin →</Link></article>}
    </div>
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="inline-link" type="submit">Sign out</button></form>
  </main>;
}
