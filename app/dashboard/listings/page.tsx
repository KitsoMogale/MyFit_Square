import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { money } from "@/lib/marketplace/listings";
export default async function Listings(){const user=await getCurrentUser();if(!user) redirect("/login");const items=await prisma.item.findMany({where:{ownerId:user.id},select:{id:true,title:true,status:true,replacementValueCents:true,reviewNotes:true},orderBy:{createdAt:"desc"}});return <main className="inner"><div className="eyebrow"><span/> YOUR ACCOUNT</div><h1>Your <em>listings.</em></h1><Link className="button" href="/dashboard/listings/new">List an item →</Link>{items.length===0?<div className="empty"><h2>No listings yet.</h2><p>Share an item to get started.</p></div>:<div className="listing-list">{items.map(i=><article key={i.id}><h2>{i.title}</h2><p>Status: {i.status.replaceAll("_"," ")} · Replacement value: {money(i.replacementValueCents)}</p>{i.reviewNotes&&<p>Review notes: {i.reviewNotes}</p>}{i.status==="APPROVED"&&<Link className="inline-link" href={`/explore/${i.id}`}>View listing →</Link>}</article>)}</div>}</main>}
