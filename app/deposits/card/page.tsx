import { cardPaymentsEnabled } from "@/lib/payshap";
import { notFound,redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import Deposits from "@/components/Deposits";
import { requireTestKey } from "@/lib/paystack/client";
import { PAYPAL_PROVIDER, paypalAvailable } from "@/lib/paypal/client";
import { pricingConfig, zarPerUsdMicros } from "@/lib/paypal/rate";
export const dynamic="force-dynamic";
function paystackAvailable(){try{requireTestKey();return true;}catch{return false;}}
export default async function DepositPage({searchParams}:{searchParams:Promise<{paypal?:string}>}){
 if(process.env.NODE_ENV==="production"||!cardPaymentsEnabled())notFound();
 const user=await getCurrentUser(); if(!user)redirect("/login");
 const {paypal}=await searchParams;
 const deposits=await prisma.securityDeposit.findMany({where:{renterId:user.id,provider:{in:["PAYSTACK_TEST",PAYPAL_PROVIDER]}},orderBy:{createdAt:"desc"},select:{id:true,amountCents:true,status:true,refundStatus:true,provider:true,chargeAmountCents:true,chargeFeeCents:true,chargeCurrency:true}});
 let pricing=null;
 if(paypalAvailable()){try{pricing={rateMicros:await zarPerUsdMicros(),...pricingConfig()};}catch{pricing=null;}}
 const providers={paystack:paystackAvailable(),paypal:!!pricing};
 const notice=paypal==="return"?"Back from PayPal. Select Verify payment below to capture and confirm it.":paypal==="cancel"?"PayPal checkout was cancelled. No money was taken.":"";
 return <main className="inner"><div className="eyebrow"><span/> DEVELOPMENT · TEST MODE</div><h1>Test your <em>deposit.</em></h1><p className="lead">Use Paystack test details or a PayPal sandbox buyer account. No real money moves, and test deposits cannot be used for bookings.</p><p>After checkout, verify the payment here. You can then request a full refund and refresh its status. Withdrawals are blocked while a rental is active or awaiting clearance.</p>{notice&&<p role="status">{notice}</p>}<Deposits deposits={deposits} providers={providers} pricing={pricing}/></main>;
}
