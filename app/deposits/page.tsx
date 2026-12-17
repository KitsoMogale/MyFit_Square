import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { expireUnpaid } from "@/lib/booking/expiry";
import { payshapId } from "@/lib/booking/pricing";
import { StatusPill } from "@/components/Status";
import { cardPaymentsEnabled, rand } from "@/lib/payshap";
import { DepositForm, PayShapDetails, ReportPaid, WithdrawDeposit } from "@/components/PayShap";

export const dynamic = "force-dynamic";
export default async function Deposits() {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  await expireUnpaid();
  const shapId = payshapId();
  const deposits = await prisma.securityDeposit.findMany({ where: { renterId: user.id, provider: "PAYSHAP" }, orderBy: { createdAt: "desc" }, select: { id: true, amountCents: true, status: true, providerReference: true, createdAt: true, renterPaidAt: true } });
  const pending = deposits.find(d => d.status === "PENDING");
  return <main className="inner"><div className="eyebrow"><span /> SECURITY DEPOSIT</div><h1>Your <em>deposit.</em></h1>
    <p className="lead">A deposit lets you rent items with delivery. It must be at least the value of the item you rent, and is refunded when you no longer need it. Prefer not to pay a deposit? You can leave your own item(s) of equal value as security when booking instead.</p>
    {!shapId ? <p>Deposits are not open yet.</p> : pending
      ? <><PayShapDetails amountCents={pending.amountCents} shapId={shapId} reference={pending.providerReference} status="Deposit not confirmed yet" /><p>Pay within 24 hours using the reference above. After that, this request expires and you&apos;ll need to start a new one.</p><ReportPaid url="/api/payshap-deposits" body={{ action: "paid", id: pending.id }} reportedAt={pending.renterPaidAt ? new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(pending.renterPaidAt) : null} /></>
      : <DepositForm />}
    <div className="listing-list">{deposits.filter(d => d !== pending).map(d => <article key={d.id}>
      <h2>{rand(d.amountCents)} deposit</h2>
      <p>{d.providerReference}  · <StatusPill status={d.status} /> · {d.createdAt.toISOString().slice(0, 10)}</p>
      {d.status === "VERIFIED" && <WithdrawDeposit id={d.id} />}
    </article>)}</div>
    {cardPaymentsEnabled() && process.env.NODE_ENV !== "production" && <p><Link className="inline-link" href="/deposits/card">Card payment testing →</Link></p>}
  </main>;
}
