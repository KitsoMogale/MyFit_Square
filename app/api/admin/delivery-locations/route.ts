import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";

// Renter locations, each with the road distance from the main taxi rank. Delivery is priced from it at R3/km.
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(2).max(100), distanceMetres: z.number().int().min(100).max(500000), serviceAreaId: z.string().uuid() }),
  z.object({ action: z.literal("update"), id: z.string().uuid(), distanceMetres: z.number().int().min(100).max(500000), active: z.boolean() }),
]);

export async function POST(request: Request) {
  const access = await requireRole("ADMIN");
  if (!access.user) return NextResponse.json({ error: "Access denied." }, { status: access.status });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  let raw: unknown; try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Enter a location name and a distance between 0.1 and 500 km." }, { status: 400 });
  const data = parsed.data, actorId = access.user.id;
  try {
    const location = data.action === "create"
      ? await prisma.deliveryLocation.create({ data: { name: data.name, distanceMetres: data.distanceMetres, serviceAreaId: data.serviceAreaId }, select: { id: true } })
      : await prisma.deliveryLocation.update({ where: { id: data.id }, data: { distanceMetres: data.distanceMetres, active: data.active }, select: { id: true } });
    await prisma.auditLog.create({ data: { actorId, action: data.action === "create" ? "DELIVERY_LOCATION_CREATED" : "DELIVERY_LOCATION_UPDATED", entityType: "DeliveryLocation", entityId: location.id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return NextResponse.json({ error: message.includes("Unique constraint") ? "That location already exists." : "The location could not be saved." }, { status: 409 });
  }
}
