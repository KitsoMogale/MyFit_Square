import { cardPaymentsEnabled } from "@/lib/payshap";
import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";
import { requireTestKey } from "@/lib/paystack/client";
import { initializeDeposit, verifyDeposit, initiateRefund, refundStatus } from "@/lib/paystack/deposits";
import { PAYPAL_CURRENCY, PAYPAL_PROVIDER, captureDepositOrder, createDepositOrder, getRefund, refundCapture, refundableUsdCents, requireSandboxConfig } from "@/lib/paypal/client";
import { paypalDepositQuote } from "@/lib/paypal/rate";

const PROVIDERS = { paystack: "PAYSTACK_TEST", paypal: PAYPAL_PROVIDER } as const;
const input=z.discriminatedUnion("action",[
  z.object({action:z.literal("fund"),provider:z.enum(["paystack","paypal"]).default("paystack"),amountCents:z.number().int().min(1000).max(10000000)}),
  z.object({action:z.enum(["verify","withdraw","refresh"]),id:z.string().uuid()})
]);

function available(provider:string){ try { if(provider===PAYPAL_PROVIDER) requireSandboxConfig(); else requireTestKey(); return true; } catch { return false; } }
function localUrl(params:Record<string,string>={}){
  const url=new URL(process.env.AUTH_URL||"http://localhost:3000");
  if(!["localhost","127.0.0.1"].includes(url.hostname)||!["http:","https:"].includes(url.protocol)) throw new Error();
  url.pathname="/deposits/card"; url.search=new URLSearchParams(params).toString(); url.hash="";
  return url.href;
}

export async function POST(request:Request) {
  if(!cardPaymentsEnabled()) return NextResponse.json({error:"Card payments are paused. Use PayShap."},{status:503});
  const user=await getCurrentUser();
  if(!user) return NextResponse.json({error:"Sign in required."},{status:401});
  if(!isSameOrigin(request)) return NextResponse.json({error:"Invalid origin."},{status:403});
  let raw:unknown; try { raw=await request.json(); } catch { return NextResponse.json({error:"Invalid request."},{status:400}); }
  const parsed=input.safeParse(raw);
  if(!parsed.success) return NextResponse.json({error:"Invalid deposit request."},{status:400});
  const data=parsed.data;

  if(data.action==="fund") {
    const provider=PROVIDERS[data.provider];
    if(!available(provider)) return NextResponse.json({error:"Deposit testing is unavailable for this provider."},{status:503});
    let callback:string,cancel:string;
    try { callback=localUrl(provider===PAYPAL_PROVIDER?{paypal:"return"}:{}); cancel=localUrl({paypal:"cancel"}); }
    catch { return NextResponse.json({error:"Configure a local AUTH_URL for testing."},{status:503}); }
    const reference=`lendit-deposit-${randomUUID()}`;
    if(provider===PAYPAL_PROVIDER) {
      let quote:Awaited<ReturnType<typeof paypalDepositQuote>>;
      try { quote=await paypalDepositQuote(data.amountCents); } catch { return NextResponse.json({error:"The exchange rate is unavailable right now. Please try again shortly."},{status:503}); }
      const usdCents=quote.chargeCents;
      const deposit=await prisma.securityDeposit.create({data:{renterId:user.id,amountCents:data.amountCents,provider,providerReference:reference,chargeAmountCents:quote.chargeCents,chargeFeeCents:quote.feeCents,exchangeRateMicros:quote.zarPerUsdMicros,chargeCurrency:PAYPAL_CURRENCY}});
      try {
        const order=await createDepositOrder({reference,usdCents,returnUrl:callback,cancelUrl:cancel});
        await prisma.securityDeposit.update({where:{id:deposit.id},data:{providerOrderId:order.orderId}});
        return NextResponse.json({url:order.approveUrl});
      } catch { return NextResponse.json({error:`PayPal checkout could not be started. Deposit ${deposit.id} remains pending and can be ignored.`},{status:502}); }
    }
    const deposit=await prisma.securityDeposit.create({data:{renterId:user.id,amountCents:data.amountCents,provider,providerReference:reference}});
    try { const url=await initializeDeposit(user.email,reference,data.amountCents,callback); return NextResponse.json({url}); }
    catch { return NextResponse.json({error:`Checkout could not be started. Check Paystack before retrying; deposit ${deposit.id} remains pending.`},{status:502}); }
  }

  const deposit=await prisma.securityDeposit.findFirst({where:{id:data.id,renterId:user.id,provider:{in:Object.values(PROVIDERS)}}});
  if(!deposit) return NextResponse.json({error:"Deposit not found."},{status:404});
  const isPaypal=deposit.provider===PAYPAL_PROVIDER;
  if(!available(deposit.provider)) return NextResponse.json({error:"Deposit testing is unavailable for this provider."},{status:503});
  const providerName=isPaypal?"PayPal":"Paystack";

  if(data.action==="verify") {
    if(deposit.status!=="PENDING") return NextResponse.json({error:"This deposit is not awaiting verification."},{status:409});
    try {
      let captureId:string|null=null;
      if(isPaypal) {
        if(!deposit.providerOrderId||!deposit.chargeAmountCents) return NextResponse.json({error:"PayPal checkout was never started for this deposit."},{status:409});
        captureId=await captureDepositOrder({orderId:deposit.providerOrderId,reference:deposit.providerReference,usdCents:deposit.chargeAmountCents});
        if(!captureId) return NextResponse.json({error:"Payment has not been confirmed. Finish approving it in PayPal first."},{status:409});
      } else if(!await verifyDeposit(deposit.providerReference,deposit.amountCents)) return NextResponse.json({error:"Payment has not been confirmed."},{status:409});
      await prisma.$transaction(async tx=>{const updated=await tx.securityDeposit.updateMany({where:{id:deposit.id,status:"PENDING"},data:{status:"VERIFIED",verifiedAt:new Date(),...(captureId?{providerCaptureId:captureId}:{})}});if(updated.count) await tx.auditLog.create({data:{actorId:user.id,action:"TEST_DEPOSIT_VERIFIED",entityType:"SecurityDeposit",entityId:deposit.id}});});
      return NextResponse.json({ok:true});
    } catch { return NextResponse.json({error:`Could not verify this payment with ${providerName}.`},{status:502}); }
  }

  const current=deposit, actorId=user.id;
  async function recordRefund(status:string,refundId?:string){
    const done=isPaypal?status==="COMPLETED":status==="processed";
    await prisma.$transaction(async tx=>{const updated=await tx.securityDeposit.updateMany({where:{id:current.id,status:"REFUND_PENDING"},data:{refundStatus:status.toLowerCase(),...(refundId?{providerRefundId:refundId}:{}),...(done?{status:"REFUNDED" as const}:{})}});if(updated.count&&done)await tx.auditLog.create({data:{actorId,action:"TEST_DEPOSIT_REFUNDED",entityType:"SecurityDeposit",entityId:current.id}});});
    return status.toLowerCase();
  }

  if(data.action==="withdraw") {
    if(isPaypal&&!deposit.providerCaptureId) return NextResponse.json({error:"This deposit has no confirmed PayPal capture."},{status:409});
    const reference=`lendit-refund-${randomUUID()}`;
    const reserved=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
      const blocked=await tx.booking.count({where:{renterId:user.id,status:{notIn:["CANCELLED","PAYMENT_FAILED"]}}});
      if(blocked) return false;
      const updated=await tx.securityDeposit.updateMany({where:{id:deposit.id,renterId:user.id,provider:deposit.provider,status:"VERIFIED"},data:{status:"REFUND_PENDING",refundReference:reference,refundStatus:"initiating"}});
      if(updated.count) await tx.auditLog.create({data:{actorId:user.id,action:"TEST_DEPOSIT_REFUND_REQUESTED",entityType:"SecurityDeposit",entityId:deposit.id}});
      return updated.count===1;
    });
    if(!reserved) return NextResponse.json({error:"Withdrawal is unavailable while a rental is active or awaiting clearance, or this deposit is already being withdrawn."},{status:409});
    try {
      if(isPaypal){const refund=await refundCapture(deposit.providerCaptureId!,reference,refundableUsdCents(deposit));return NextResponse.json({ok:true,status:await recordRefund(refund.status,refund.refundId)});}
      await initiateRefund(deposit.providerReference,reference); return NextResponse.json({ok:true});
    }
    catch { return NextResponse.json({error:"The refund outcome is uncertain. Refresh its status or contact support; do not start another refund."},{status:502}); }
  }

  if(deposit.status!=="REFUND_PENDING"||!deposit.refundReference) return NextResponse.json({error:"No refund is awaiting confirmation."},{status:409});
  try {
    if(isPaypal) {
      if(!deposit.providerCaptureId||!deposit.chargeAmountCents) return NextResponse.json({error:"This deposit has no confirmed PayPal capture."},{status:409});
      if(!deposit.providerRefundId) {
        // The original refund call had an uncertain outcome; repeating it with the same idempotency key returns the same refund.
        const refund=await refundCapture(deposit.providerCaptureId,deposit.refundReference,refundableUsdCents(deposit));
        return NextResponse.json({ok:true,status:await recordRefund(refund.status,refund.refundId)});
      }
      const status=await getRefund(deposit.providerRefundId,{refundReference:deposit.refundReference,usdCents:refundableUsdCents(deposit)});
      if(!status) return NextResponse.json({error:"PayPal has not confirmed this refund. Contact support if it remains unresolved."},{status:409});
      return NextResponse.json({ok:true,status:await recordRefund(status)});
    }
    const status=await refundStatus(deposit.refundReference,deposit.amountCents);
    if(!status) return NextResponse.json({error:"Paystack has not confirmed this refund. Contact support if it remains unresolved."},{status:409});
    return NextResponse.json({ok:true,status:await recordRefund(status)});
  } catch { return NextResponse.json({error:`Could not check the refund with ${providerName}.`},{status:502}); }
}
