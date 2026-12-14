import { cardPaymentsEnabled } from "@/lib/payshap";
﻿import { redirect,notFound } from "next/navigation";
import { requireRole } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { TestPaymentButton,VerifyTestPayment } from "@/components/PaystackTest";
export const dynamic="force-dynamic";
export default async function Payments(){if(!cardPaymentsEnabled())notFound();if(process.env.NODE_ENV==="production")notFound();const access=await requireRole("ADMIN");if(access.status===401)redirect("/login");if(!access.user)return <main className="inner"><h1>Access denied.</h1></main>;const payments=await prisma.paystackTestPayment.findMany({where:{adminId:access.user.id},orderBy:{createdAt:"desc"},take:20,select:{reference:true,status:true,createdAt:true}});return <main className="inner"><div className="eyebrow"><span/> ADMINISTRATION · TEST MODE</div><h1>Paystack <em>test.</em></h1><p className="lead">Run a R10 simulated checkout using Paystack test details. This does not create a booking, verify a deposit or move real money.</p><TestPaymentButton/><div className="listing-list">{payments.map(p=><article key={p.reference}><h2>R10 test payment</h2><p>Reference: {p.reference}</p><p>Status: {p.status.replaceAll("_"," ")} · {p.createdAt.toISOString().slice(0,10)}</p>{p.status!=="SUCCEEDED"&&<VerifyTestPayment reference={p.reference}/>}</article>)}</div></main>}
