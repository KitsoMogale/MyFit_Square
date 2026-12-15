import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { ListingForm } from "@/components/ListingForm";

export const dynamic = "force-dynamic";
export default async function NewCompanyItem() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  const [categories, areas] = await Promise.all([
    prisma.category.findMany({ where: { slug: { in: ["clothing", "shoes"] } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.serviceArea.findMany({ where: { active: true }, select: { id: true, name: true } }),
  ]);
  return <main className="inner"><div className="eyebrow"><span /> ADMIN · COMPANY ITEM</div><h1>Add a company <em>item.</em></h1>
    <p className="lead">This item is published immediately as MyFit Square&apos;s own. Photos get a white background automatically, which can take up to a minute.</p>
    <ListingForm categories={categories} areas={areas} company /></main>;
}
