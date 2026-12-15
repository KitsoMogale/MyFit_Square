import Link from "next/link";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { rand } from "@/lib/payshap";

export const dynamic = "force-dynamic";
export default async function CompanyItems() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  const items = await prisma.item.findMany({ where: { companyOwned: true }, select: { id: true, title: true, status: true, replacementValueCents: true, category: { select: { name: true } } }, orderBy: { createdAt: "desc" } });
  return <main className="inner"><div className="eyebrow"><span /> ADMIN</div><h1>Company <em>items.</em></h1>
    <p className="lead">Items MyFit Square owns. They are published straight away and the company keeps 100% of the rental.</p>
    <p><Link className="button" href="/admin/items/new">Add a company item →</Link></p>
    {items.length ? <table><thead><tr><th>Item</th><th>Category</th><th>Value</th><th>Status</th></tr></thead><tbody>
      {items.map(i => <tr key={i.id}><td><Link className="inline-link" href={`/explore/${i.id}`}>{i.title}</Link></td><td>{i.category.name}</td><td>{rand(i.replacementValueCents)}</td><td>{i.status.replaceAll("_", " ").toLowerCase()}</td></tr>)}
    </tbody></table> : <p>No company items yet.</p>}
    <p><Link className="inline-link" href="/admin">← Admin overview</Link></p>
  </main>;
}
