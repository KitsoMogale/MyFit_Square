import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { rand } from "@/lib/payshap";
import { DELIVERY_TRIPS, oneWayFareCents } from "@/lib/booking/pricing";
import { LocationForm, LocationRow } from "@/components/PayShap";

export const dynamic = "force-dynamic";
export default async function DeliveryLocations() {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  const [areas, locations] = await Promise.all([
    prisma.serviceArea.findMany({ where: { active: true }, select: { id: true, name: true } }),
    prisma.deliveryLocation.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { serviceArea: { select: { name: true } } } }),
  ]);
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION</div><h1>Delivery <em>locations.</em></h1>
    <p className="lead">Each location has its road distance from the main taxi rank. Renters choose their area when booking with a deposit, and pay R3 per km × {DELIVERY_TRIPS} trips.</p>
    {areas.length ? <LocationForm areas={areas} /> : <p>Create a service area on the admin overview first.</p>}
    <div className="listing-list">{locations.map(l => <article key={l.id}>
      <h2>{l.name} {l.active ? "" : "(inactive)"}</h2>
      <p>{l.serviceArea.name} · {(l.distanceMetres / 1000).toFixed(1)} km · {rand(oneWayFareCents(l.distanceMetres))} one way · renter pays {rand(oneWayFareCents(l.distanceMetres) * DELIVERY_TRIPS)} delivery</p>
      <LocationRow id={l.id} distanceMetres={l.distanceMetres} active={l.active} />
    </article>)}</div>
  </main>;
}
