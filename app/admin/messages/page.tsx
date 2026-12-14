import Link from "next/link";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";

export const dynamic = "force-dynamic";
export default async function AdminMessages() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  // Latest message per customer, with how many customer messages staff have not read.
  const threads = await prisma.$queryRaw<{ userId: string; name: string | null; email: string; body: string; createdAt: Date; unread: bigint }[]>`
    SELECT DISTINCT ON (m."userId") m."userId", u."name", u."email", m."body", m."createdAt",
      (SELECT count(*) FROM "Message" x WHERE x."userId" = m."userId" AND x."fromStaff" = false AND x."readByStaffAt" IS NULL) AS unread
    FROM "Message" m JOIN "User" u ON u."id" = m."userId"
    ORDER BY m."userId", m."createdAt" DESC`;
  threads.sort((a, b) => Number(b.unread) - Number(a.unread) || b.createdAt.getTime() - a.createdAt.getTime());
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION</div><h1>Customer <em>messages.</em></h1>
    {!threads.length ? <p>No conversations yet.</p> : <div className="listing-list">{threads.map(t => <article key={t.userId}>
      <h2><Link href={`/admin/messages/${t.userId}`}>{t.name ?? t.email}</Link>{Number(t.unread) ? ` · ${t.unread} unread` : ""}</h2>
      <p>{t.email} · {t.createdAt.toISOString().slice(0, 16).replace("T", " ")}</p>
      <p>{t.body.slice(0, 160)}{t.body.length > 160 ? "…" : ""}</p>
    </article>)}</div>}
  </main>;
}
