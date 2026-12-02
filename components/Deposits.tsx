"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

type Deposit={id:string;amountCents:number;status:string;refundStatus:string|null;provider:string;chargeAmountCents:number|null;chargeCurrency:string|null};
type Provider="paystack"|"paypal";
const label=(p:string)=>p.startsWith("PAYPAL")?"PayPal":"Paystack";
export default function Deposits({deposits,providers,zarPerUsd}:{deposits:Deposit[];providers:Record<Provider,boolean>;zarPerUsd:number|null}) {
 const [amount,setAmount]=useState("100"); const [provider,setProvider]=useState<Provider>(providers.paystack?"paystack":"paypal");
 const [busy,setBusy]=useState(false); const [message,setMessage]=useState(""); const router=useRouter();
 const validAmount=/^\d+(\.\d{1,2})?$/.test(amount);
 const usdPreview=provider==="paypal"&&zarPerUsd&&validAmount?(Math.ceil(Math.round(Number(amount)*100)/zarPerUsd)/100).toFixed(2):null;
 async function submit(body:object) {setBusy(true);setMessage("");try {const response=await fetch("/api/deposits",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});const result=await response.json();if(!response.ok){setMessage(result.error||"Request failed.");return;}if(result.url){window.location.assign(result.url);return;}setMessage(result.status?`Refund status: ${result.status}.`:"Request submitted. Refresh the refund status to see updates.");}catch{setMessage("The request could not be completed. Refresh the page and check its status before trying again.");}finally{setBusy(false);router.refresh();}}
 const none=!providers.paystack&&!providers.paypal;
 return <>{none?<p>No payment provider is configured. See docs/paypal-sandbox.md or docs/paystack-test.md.</p>:<form onSubmit={e=>{e.preventDefault();if(!validAmount){setMessage("Enter a valid amount in rand.");return;}void submit({action:"fund",provider,amountCents:Math.round(Number(amount)*100)});}}>
  <fieldset><legend>Payment provider</legend>{(["paystack","paypal"] as const).map(p=><label key={p} style={{marginRight:16}}><input type="radio" name="provider" value={p} checked={provider===p} disabled={!providers[p]} onChange={()=>setProvider(p)}/> {p==="paystack"?"Paystack (test)":"PayPal (sandbox)"}{!providers[p]&&" · not configured"}</label>)}</fieldset>
  <label>Test deposit amount (R)<br/><input type="text" inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} /></label>
  <p>Test amounts: R10 to R100,000.{usdPreview&&` PayPal does not support rand, so you will be charged about US$${usdPreview} (R${zarPerUsd!.toFixed(2)} per US$).`}</p>
  <button className="button" disabled={busy}>Start test deposit</button></form>}
 {message&&<p role="status">{message}</p>}
 <div className="listing-list">{deposits.map(d=><article key={d.id}><h2>R{(d.amountCents/100).toFixed(2)} test deposit</h2><p>{label(d.provider)}{d.chargeAmountCents&&d.chargeCurrency?` · charged ${d.chargeCurrency} ${(d.chargeAmountCents/100).toFixed(2)}`:""} · Status: {d.status.replaceAll("_"," ")}{d.refundStatus?` · refund: ${d.refundStatus}`:""}</p>{d.status==="PENDING"&&<button className="button" disabled={busy} onClick={()=>submit({action:"verify",id:d.id})}>Verify payment</button>}{d.status==="VERIFIED"&&<button className="button" disabled={busy} onClick={()=>submit({action:"withdraw",id:d.id})}>Request full refund</button>}{d.status==="REFUND_PENDING"&&<button className="button" disabled={busy} onClick={()=>submit({action:"refresh",id:d.id})}>Refresh refund status</button>}</article>)}</div></>;
}
