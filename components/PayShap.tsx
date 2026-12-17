"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const money = (c: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(c / 100);

async function send(url: string, body: unknown) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Request failed.");
  return d;
}

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="button small" onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* clipboard blocked */ } }}>{done ? "Copied" : label}</button>;
}

/** The PayShap payment box: amount, ShapID and reference, each copyable, with the steps to pay. */
export function PayShapDetails({ amountCents, shapId, reference, status }: { amountCents: number; shapId: string; reference: string; status: string }) {
  return <div className="empty payshap">
    <p className="eyebrow"><span /> AMOUNT TO PAY</p>
    <h2>{money(amountCents)}</h2>
    <p><strong>PayShap ID</strong><br /><code>{shapId}</code> <CopyButton value={shapId} label="Copy ID" /></p>
    <p><strong>Payment reference</strong><br /><code>{reference}</code> <CopyButton value={reference} label="Copy reference" /></p>
    <p role="status"><strong>{status}</strong></p>
    <ul>
      <li>Use <strong>{reference}</strong> as the reference, so we can match your payment.</li>
      <li>Confirm the payment. Admin will verify.</li>
    </ul>
  </div>;
}

type Location = { id: string; name: string; distanceMetres: number };
type Quote = { price: { rentalFeeCents: number; logisticsFeeCents: number; renterTotalCents: number }; lines: { itemId: string; priceCents: number }[]; totalValueCents: number };
export type BasketItem = { id: string; title: string; category: string; valueCents: number; priceCents: number; from: string; until: string };

// The basket lives in this browser only: a convenience list of item ids until the booking is made.
const BASKET_KEY = "mfs-basket";
export function readBasket(): string[] { try { const v = JSON.parse(localStorage.getItem(BASKET_KEY) ?? "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string").slice(0, 10) : []; } catch { return []; } }
const BASKET_EVENT = "mfs-basket-change";
function writeBasket(ids: string[]) { try { localStorage.setItem(BASKET_KEY, JSON.stringify(ids)); } catch { /* storage unavailable */ } window.dispatchEvent(new Event(BASKET_EVENT)); }
const basketHref = (ids: string[]) => ids.length ? `/book?items=${ids.join(",")}` : "/book";

/** Keeps a component in step with the basket, including changes made in other tabs. */
function useBasket() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const sync = () => setIds(readBasket()); sync();
    window.addEventListener(BASKET_EVENT, sync); window.addEventListener("storage", sync);
    return () => { window.removeEventListener(BASKET_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  return ids;
}

/** Header link to the basket, with the number of items in it. */
export function BasketLink() {
  const ids = useBasket();
  return <Link className="text-link basket-link" href={basketHref(ids)} aria-label={`Basket, ${ids.length} item${ids.length === 1 ? "" : "s"}`}>Basket{ids.length > 0 && <span className="badge tone-info">{ids.length}</span>}</Link>;
}

/** Adds an item and lets the renter keep browsing; the basket stays in the header until they book. */
export function AddToBasket({ itemId }: { itemId: string }) {
  const ids = useBasket(); const [message, setMessage] = useState("");
  const inBasket = ids.includes(itemId);
  if (inBasket) return <div className="added">
    <span className="pill tone-success">✓ In your basket</span>
    <Link className="button" href={basketHref(ids)}>View basket ({ids.length}) →</Link>
    <Link className="inline-link" href="/explore">Keep browsing</Link>
    <button type="button" className="inline-link" onClick={() => writeBasket(readBasket().filter(x => x !== itemId))}>Remove</button>
  </div>;
  return <p><button className="button" onClick={() => {
    const current = readBasket();
    if (current.length >= 10) { setMessage("A booking can have up to 10 items."); return; }
    writeBasket([...current, itemId]); setMessage("");
  }}>Add to basket</button>{message && <span role="alert"> {message}</span>}</p>;
}

/** Restores the basket into the URL when someone opens /book without items. */
export function BasketRestore() {
  const router = useRouter();
  useEffect(() => { const ids = readBasket(); if (ids.length) router.replace(`/book?items=${ids.join(",")}`); }, [router]);
  return null;
}

export function BookingForm({ items, locations, depositCents }: { items: BasketItem[]; locations: Location[]; depositCents: number }) {
  const router = useRouter();
  const totalValue = items.reduce((t, i) => t + i.valueCents, 0);
  const from = items.reduce((m, i) => i.from > m ? i.from : m, ""), until = items.reduce((m, i) => !m || i.until < m ? i.until : m, "");
  const canUseDeposit = depositCents >= totalValue && locations.length > 0;
  const [date, setDate] = useState(from);
  const [securityType, setSecurity] = useState<"DEPOSIT" | "ITEM">(canUseDeposit ? "DEPOSIT" : "ITEM");
  const [locationId, setLocation] = useState(locations[0]?.id ?? "");
  const [quote, setQuote] = useState<Quote | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const reset = () => setQuote(null);
  const itemIds = items.map(i => i.id);
  const security = () => securityType === "DEPOSIT" ? { securityType, deliveryLocationId: locationId } : { securityType };
  const remove = (id: string) => { const ids = readBasket().filter(x => x !== id); writeBasket(ids); router.replace(basketHref(ids)); };
  const location = locations.find(l => l.id === locationId);

  async function getQuote(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage(""); setQuote(null);
    try { setQuote(await send("/api/bookings/quote", { itemIds, date, ...security() })); } catch (err) { setMessage((err as Error).message); } finally { setBusy(false); }
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (!quote) return; setBusy(true); setMessage("");
    const form = new FormData(e.currentTarget);
    itemIds.forEach(id => form.append("itemIds", id)); form.set("date", date); form.set("securityType", securityType);
    if (securityType === "DEPOSIT") { form.set("deliveryLocationId", locationId); form.delete("collateralPhotos"); form.delete("collateralDescription"); form.delete("collateralValue"); }
    else { const v = Number(form.get("collateralValue")); if (!Number.isFinite(v) || v <= 0) { setMessage("Enter the value of your security item(s)."); setBusy(false); return; } form.delete("collateralValue"); form.set("collateralValueCents", String(Math.round(v * 100))); }
    try {
      const r = await fetch("/api/bookings", { method: "POST", body: form }); const d = await r.json();
      if (!r.ok) { setMessage(d.error); return; }
      writeBasket([]); router.push(`/dashboard/rentals/${d.id}`); router.refresh();
    } catch { setMessage("Could not create the booking."); } finally { setBusy(false); }
  }

  return <div>
    <table><tbody>{items.map(i => <tr key={i.id}><td>{i.title} <small>({i.category === "shoes" ? "5% of value" : "per item"})</small></td><td>{money(i.priceCents)}</td><td><button type="button" className="inline-link" onClick={() => remove(i.id)}>Remove</button></td></tr>)}</tbody></table>
    <p>Security needed: <strong>{money(totalValue)}</strong> (the total value of these items).</p>
    {from > until ? <p role="alert">These items have no day in common. Remove one to continue.</p> : <form className="listing-form" onSubmit={getQuote}>
      <label>Rental day<input type="date" value={date} min={from} max={until} onChange={e => { setDate(e.target.value); reset(); }} required /></label>
      <fieldset><legend>Security</legend>
        <label><input type="radio" name="security" checked={securityType === "DEPOSIT"} disabled={!canUseDeposit} onChange={() => { setSecurity("DEPOSIT"); reset(); }} /> My PayShap deposit ({money(depositCents)} available), with delivery</label>
        {!canUseDeposit && <small>You need a verified deposit of at least {money(totalValue)}. <a className="inline-link" href="/deposits">Pay a deposit</a></small>}
        <label><input type="radio" name="security" checked={securityType === "ITEM"} onChange={() => { setSecurity("ITEM"); reset(); }} /> Leave my own item(s) worth at least {money(totalValue)} as security, and collect from you in town (no delivery charge)</label>
      </fieldset>
      {securityType === "DEPOSIT" && <label>Your area<select value={locationId} onChange={e => { setLocation(e.target.value); reset(); }}>{locations.map(l => <option key={l.id} value={l.id}>{l.name} ({(l.distanceMetres / 1000).toFixed(1)} km)</option>)}</select></label>}
      {securityType === "DEPOSIT" && location && <small>Delivery: {(location.distanceMetres / 1000).toFixed(1)} km × R3 × 4 trips</small>}
      <button className="button" disabled={busy}>Calculate price</button>
    </form>}
    {quote && <form className="listing-form" onSubmit={submit}>
      <table><tbody>
        <tr><td>Rental ({items.length} item{items.length > 1 ? "s" : ""}, 1 day)</td><td>{money(quote.price.rentalFeeCents)}</td></tr>
        <tr><td>Delivery</td><td>{quote.price.logisticsFeeCents ? money(quote.price.logisticsFeeCents) : "None (you collect and return)"}</td></tr>
        <tr><td><strong>Total to pay</strong></td><td><strong>{money(quote.price.renterTotalCents)}</strong></td></tr>
      </tbody></table>
      {securityType === "ITEM" && <>
        <label>Describe your security item(s)<textarea name="collateralDescription" minLength={10} maxLength={1000} required placeholder="e.g. Black leather jacket, brand X, size M, bought 2025" /></label>
        <label>Their total value (R)<input name="collateralValue" type="number" min={totalValue / 100} step="0.01" required /></label>
        <label>Photos (1 to 3, under 2 MB each)<input name="collateralPhotos" type="file" accept="image/jpeg,image/png,image/webp" multiple required /></label>
        <p>We review your security item before you pay. Bring it when you collect; we return it when the rental items come back.</p>
      </>}
      {securityType === "DEPOSIT" && <p>You will have 24 hours to pay by PayShap. Unpaid bookings expire and the items are released.</p>}
      <button className="button" disabled={busy}>{securityType === "ITEM" ? "Submit for review" : "Book and pay by PayShap"}</button>
    </form>}
    {message && <p role="alert">{message}</p>}
    <p><Link className="inline-link" href="/explore">← Add more items</Link></p>
  </div>;
}

/** "I've paid" button: tells staff to check the bank. It never confirms the payment by itself. */
export function ReportPaid({ url, body, reportedAt }: { url: string; body: object; reportedAt: string | null }) {
  const router = useRouter(); const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  if (reportedAt) return <p className="notice tone-success" role="status"><strong>Thanks, we&apos;ll check our bank.</strong> You told us you paid on {reportedAt}. We confirm here once the money shows in our account.</p>;
  return <><button className="button" disabled={busy} onClick={async () => { if (!confirm("Have you sent the PayShap payment with the reference shown?")) return; setBusy(true); try { await send(url, body); router.refresh(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); } }}>I&apos;ve paid</button>{message && <p role="alert">{message}</p>}</>;
}

export function CancelBooking({ id }: { id: string }) {
  const router = useRouter(); const [message, setMessage] = useState("");
  return <><button className="button" onClick={async () => { if (!confirm("Cancel this booking?")) return; try { await send(`/api/bookings/${id}/cancel`, {}); router.refresh(); } catch (e) { setMessage((e as Error).message); } }}>Cancel booking</button>{message && <p role="alert">{message}</p>}</>;
}

export function DepositForm() {
  const router = useRouter(); const [amount, setAmount] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  return <form className="listing-form" onSubmit={async e => {
    e.preventDefault(); setMessage("");
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) { setMessage("Enter an amount in rand."); return; }
    setBusy(true);
    try { await send("/api/payshap-deposits", { action: "create", amountCents: Math.round(Number(amount) * 100) }); setAmount(""); router.refresh(); } catch (err) { setMessage((err as Error).message); } finally { setBusy(false); }
  }}>
    <label>Deposit amount (R)<input inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 2000" required /></label>
    <p>Your deposit must be at least the value of the item you want to rent. It is refundable when you have no rental in progress.</p>
    <button className="button" disabled={busy}>Get payment details</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}

export function WithdrawDeposit({ id }: { id: string }) {
  const router = useRouter(); const [message, setMessage] = useState("");
  return <><button className="button" onClick={async () => { if (!confirm("Request a refund of this deposit?")) return; try { await send("/api/payshap-deposits", { action: "withdraw", id }); router.refresh(); } catch (e) { setMessage((e as Error).message); } }}>Request refund</button>{message && <p role="alert">{message}</p>}</>;
}

export function MessageForm({ userId }: { userId?: string }) {
  const router = useRouter(); const [body, setBody] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  return <form className="listing-form" onSubmit={async e => {
    e.preventDefault(); setBusy(true); setMessage("");
    try { await send("/api/messages", { body, userId }); setBody(""); router.refresh(); } catch (err) { setMessage((err as Error).message); } finally { setBusy(false); }
  }}>
    <label>{userId ? "Reply to customer" : "Message the MyFit Square team"}<textarea value={body} onChange={e => setBody(e.target.value)} maxLength={2000} required /></label>
    <button className="button" disabled={busy}>Send</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}

/** Admin action buttons for one booking. Which ones show depends on its status. */
export type OwnerDue = { ownerId: string; name: string; amountCents: number; titles: string[] };
export function AdminBookingActions({ id, status, securityType, collateralStatus, totalCents, reference, owed }: { id: string; status: string; securityType: string | null; collateralStatus: string | null; totalCents: number; reference: string; owed: OwnerDue[] }) {
  const router = useRouter(); const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [amountOk, setAmountOk] = useState(false), [refOk, setRefOk] = useState(false);
  const [notes, setNotes] = useState(""), [method, setMethod] = useState<"EFT" | "PAYSHAP">("EFT"), [payoutRef, setPayoutRef] = useState("");
  async function act(body: Record<string, unknown>) { setBusy(true); setMessage(""); try { await send(`/api/admin/bookings/${id}`, body); router.refresh(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); } }
  const isItem = securityType === "ITEM";
  return <div className="listing-form">
    {status === "AWAITING_SECURITY_REVIEW" && <>
      <label>Notes (required to reject)<input value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /></label>
      <div className="form-row"><button className="button" disabled={busy} onClick={() => act({ action: "approve_security", notes })}>Approve security item</button><button className="button" disabled={busy} onClick={() => act({ action: "reject_security", notes })}>Reject</button></div>
    </>}
    {(status === "AWAITING_PAYMENT" || status === "EXPIRED") && <>
      <p>Check your <strong>business bank account</strong> before confirming. Do not rely on customer screenshots.</p>
      <label><input type="checkbox" checked={amountOk} onChange={e => setAmountOk(e.target.checked)} /> I received exactly {money(totalCents)}</label>
      <label><input type="checkbox" checked={refOk} onChange={e => setRefOk(e.target.checked)} /> The payment reference is {reference}</label>
      {status === "EXPIRED" && <small>This booking expired. Accepting a late payment works only if the dates are still free.</small>}
      <button className="button" disabled={busy || !amountOk || !refOk} onClick={() => act({ action: "mark_paid", amountConfirmed: true, referenceConfirmed: true })}>Mark payment received</button>
      <p>Wrong amount? Do not confirm. Message the customer instead.</p>
    </>}
    {status === "PAID_CONFIRMED" && isItem && collateralStatus === "APPROVED" && <button className="button" disabled={busy} onClick={() => act({ action: "security_received" })}>Security item received from renter</button>}
    {status === "PAID_CONFIRMED" && (!isItem || collateralStatus === "RECEIVED") && <>
      <label>Inspection notes (optional)<input value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /></label>
      <button className="button" disabled={busy} onClick={() => act({ action: "mark_returned", notes })}>Item returned and inspected</button>
    </>}
    {(status === "RETURNED" || status === "COMPLETED") && isItem && collateralStatus === "RECEIVED" && <button className="button" disabled={busy} onClick={() => act({ action: "security_returned" })}>Security item given back to renter</button>}
    {status === "RETURNED" && (!isItem || collateralStatus === "RETURNED") && (owed.length ? <>
      <p>Pay each owner, then record it. The booking completes after the last payout.</p>
      <label>Method<select value={method} onChange={e => setMethod(e.target.value as "EFT" | "PAYSHAP")}><option value="EFT">EFT</option><option value="PAYSHAP">PayShap</option></select></label>
      <label>Payout reference<input value={payoutRef} onChange={e => setPayoutRef(e.target.value)} maxLength={100} /></label>
      {owed.map(o => <p key={o.ownerId}>{o.name}: <strong>{money(o.amountCents)}</strong> for {o.titles.join(", ")} <button className="button small" disabled={busy || payoutRef.trim().length < 3} onClick={() => { act({ action: "record_payout", ownerId: o.ownerId, payoutMethod: method, payoutReference: payoutRef }); setPayoutRef(""); }}>Record payout</button></p>)}
    </> : <><p>All items are company-owned; nothing to pay out.</p><button className="button" disabled={busy} onClick={() => act({ action: "complete" })}>Complete booking</button></>)}
    {["AWAITING_SECURITY_REVIEW", "AWAITING_PAYMENT", "EXPIRED"].includes(status) && <details><summary>Cancel booking</summary>
      <label>Reason (sent to the customer)<input value={notes} onChange={e => setNotes(e.target.value)} maxLength={1000} /></label>
      <button className="button" disabled={busy || notes.trim().length < 5} onClick={() => act({ action: "cancel", notes })}>Cancel booking</button>
    </details>}
    {message && <p role="alert">{message}</p>}
  </div>;
}

export function AdminDepositActions({ id, status, amountCents, reference }: { id: string; status: string; amountCents: number; reference: string }) {
  const router = useRouter(); const [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [amountOk, setAmountOk] = useState(false), [refOk, setRefOk] = useState(false), [method, setMethod] = useState<"EFT" | "PAYSHAP">("EFT"), [refundRef, setRefundRef] = useState("");
  async function act(body: Record<string, unknown>) { setBusy(true); setMessage(""); try { await send(`/api/admin/deposits/${id}`, body); router.refresh(); } catch (e) { setMessage((e as Error).message); } finally { setBusy(false); } }
  return <div className="listing-form">
    {(status === "PENDING" || status === "EXPIRED") && <>
      <label><input type="checkbox" checked={amountOk} onChange={e => setAmountOk(e.target.checked)} /> I received exactly {money(amountCents)} in the business account</label>
      <label><input type="checkbox" checked={refOk} onChange={e => setRefOk(e.target.checked)} /> The payment reference is {reference}</label>
      <button className="button" disabled={busy || !amountOk || !refOk} onClick={() => act({ action: "mark_received", amountConfirmed: true, referenceConfirmed: true })}>Mark deposit received</button>
    </>}
    {status === "REFUND_PENDING" && <>
      <p>Refund {money(amountCents)} to the customer, then record it.</p>
      <label>Method<select value={method} onChange={e => setMethod(e.target.value as "EFT" | "PAYSHAP")}><option value="EFT">EFT</option><option value="PAYSHAP">PayShap</option></select></label>
      <label>Refund reference<input value={refundRef} onChange={e => setRefundRef(e.target.value)} maxLength={100} /></label>
      <button className="button" disabled={busy || refundRef.trim().length < 3} onClick={() => act({ action: "mark_refunded", refundMethod: method, refundReference: refundRef })}>Record refund</button>
    </>}
    {message && <p role="alert">{message}</p>}
  </div>;
}

export function LocationForm({ areas }: { areas: { id: string; name: string }[] }) {
  const router = useRouter(); const [message, setMessage] = useState("");
  return <form className="listing-form" onSubmit={async e => {
    e.preventDefault(); const f = new FormData(e.currentTarget); setMessage("");
    try { await send("/api/admin/delivery-locations", { action: "create", name: f.get("name"), serviceAreaId: f.get("serviceAreaId"), distanceMetres: Math.round(Number(f.get("km")) * 1000) }); (e.target as HTMLFormElement).reset(); router.refresh(); } catch (err) { setMessage((err as Error).message); }
  }}>
    <label>Service area<select name="serviceAreaId">{areas.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
    <label>Location name<input name="name" minLength={2} maxLength={100} required placeholder="e.g. Seshego Zone 1" /></label>
    <label>Road distance from the main taxi rank (km)<input name="km" type="number" min="0.1" max="500" step="0.1" required /></label>
    <p>Delivery charged to renters = km × R3 × 4 (deliver there and back, collect there and back).</p>
    <button className="button">Add location</button>
    {message && <p role="alert">{message}</p>}
  </form>;
}

export function LocationRow({ id, distanceMetres, active }: { id: string; distanceMetres: number; active: boolean }) {
  const router = useRouter(); const [km, setKm] = useState((distanceMetres / 1000).toFixed(1)), [message, setMessage] = useState("");
  async function save(nextActive: boolean) { setMessage(""); try { await send("/api/admin/delivery-locations", { action: "update", id, distanceMetres: Math.round(Number(km) * 1000), active: nextActive }); router.refresh(); } catch (e) { setMessage((e as Error).message); } }
  return <div className="form-row"><input type="number" min="0.1" step="0.1" value={km} onChange={e => setKm(e.target.value)} aria-label="Distance in km" /><button className="button small" onClick={() => save(active)}>Save km</button><button className="button small" onClick={() => save(!active)}>{active ? "Deactivate" : "Activate"}</button>{message && <span role="alert">{message}</span>}</div>;
}
