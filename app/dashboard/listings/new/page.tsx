import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { ListingForm } from "@/components/ListingForm";
export const dynamic="force-dynamic";
export default async function NewListing(){const user=await getCurrentUser();if(!user) redirect("/login");const [categories,areas]=await Promise.all([prisma.category.findMany({where:{slug:{in:["clothing","shoes"]}},select:{id:true,name:true},orderBy:{name:"asc"}}),prisma.serviceArea.findMany({where:{active:true},select:{id:true,name:true}})]);return <main className="inner"><div className="eyebrow"><span/> SHARE WITH MYFIT SQUARE</div><h1>List your <em>item.</em></h1><p className="lead">Tell us about your item. Every listing is reviewed before it appears on MyFit Square.</p><ListingForm categories={categories} areas={areas} isAdmin={user.roles.some(r=>r.role==="ADMIN")}/></main>}
