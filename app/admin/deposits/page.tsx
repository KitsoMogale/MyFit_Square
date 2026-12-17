import Link from "next/link";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { expireUnpaid } from "@/lib/booking/expiry";
import { StatusPill } from "@/components/Status";
import { rand } from "@/lib/payshap";
import { AdminDepositActions } from "@/components/PayShap";

export const dynamic = "force-dynamic";
export default async function AdminDeposits() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  await expireUnpaid();
  const deposits = await prisma.securityDeposit.findMany({ where: { provider: "PAYSHAP" }, orderBy: [{ status: "asc" }, { createdAt: "asc" }], take: 200, include: { renter: { select: { id: true, name: true, email: true } } } });
  const open = deposits.filter(d => ["PENDING", "REFUND_PENDING", "EXPIRED"].includes(d.status)), rest = deposits.filter(d => !open.includes(d));
  const row = (d: typeof deposits[number]) => <article key={d.id}>
    <h2>{d.providerReference} · {rand(d.amountCents)} <StatusPill status={d.status} /></h2>
    {d.status === "PENDING" && d.renterPaidAt && <p className="notice tone-warning" role="status"><strong>Renter says they paid</strong> ({d.renterPaidAt.toISOString().slice(0, 16).replace("T", " ")} UTC). Check the bank for {d.providerReference}.</p>}
    <p>{d.renter.name} ({d.renter.email}) · requested {d.createdAt.toISOString().slice(0, 10)} · <Link className="inline-link" href={`/admin/messages/${d.renter.id}`}>Message</Link>{d.refundReference ? ` · refunded ${d.refundReference}` : ""}</p>
    <AdminDepositActions id={d.id} status={d.status} amountCents={d.amountCents} reference={d.providerReference} />
  </article>;
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION</div><h1>PayShap <em>deposits.</em></h1>
    <h2>Needs action</h2>{open.length ? <div className="listing-list">{open.map(row)}</div> : <p>Nothing to do.</p>}
    <h2>Other deposits</h2>{rest.length ? <div className="listing-list">{rest.map(row)}</div> : <p>None.</p>}
  </main>;
}
