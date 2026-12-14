import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { imageType, isSameOrigin } from "@/lib/marketplace/validation";
import { PAYMENT_WINDOW_MS, basketSchema, bookingEnabled, securitySchema } from "@/lib/booking/pricing";
import { prisma } from "@/lib/db";
import { quote } from "@/lib/booking/quote";
import { expireUnpaid } from "@/lib/booking/expiry";
import { nextReference, postMessage, rand } from "@/lib/payshap";

const collateralSchema = z.object({ collateralDescription: z.string().trim().min(10).max(1000), collateralValueCents: z.coerce.number().int().min(100).max(100000000) });
const USER_ERRORS = ["Item is", "You cannot", "Dates are", "Only one", "Choose", "A verified", "Rental total", "Invalid replacement", "Security item"];

export async function POST(request: Request) {
  if (!bookingEnabled()) return NextResponse.json({ error: "Bookings are not open." }, { status: 503 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  const size = Number(request.headers.get("content-length") || 0);
  if (!size || size > 7_000_000) return NextResponse.json({ error: "Upload is too large." }, { status: 413 });
  let form: FormData; try { form = await request.formData(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
  const basket = basketSchema.safeParse({ itemIds: form.getAll("itemIds").filter(v => typeof v === "string"), date: fields.date }), security = securitySchema.safeParse(fields);
  if (!basket.success) return NextResponse.json({ error: "Choose 1 to 10 items and a valid date." }, { status: 400 });
  if (!security.success) return NextResponse.json({ error: "Choose how you will provide security." }, { status: 400 });
  const { itemIds, date } = basket.data;
  const day = new Date(`${date}T00:00:00Z`);

  // Item as security: description, declared value and 1–3 photos for admin approval before payment.
  let collateral: z.infer<typeof collateralSchema> | null = null; const photos: { contentType: string; data: Uint8Array<ArrayBuffer> }[] = [];
  if (security.data.securityType === "ITEM") {
    const parsed = collateralSchema.safeParse(fields);
    if (!parsed.success) return NextResponse.json({ error: "Describe your security item(s) and their value." }, { status: 400 });
    collateral = parsed.data;
    const files = form.getAll("collateralPhotos");
    if (files.length < 1 || files.length > 3) return NextResponse.json({ error: "Add 1 to 3 photos of your security item(s)." }, { status: 400 });
    for (const file of files) {
      if (!(file instanceof File) || file.size === 0 || file.size > 2_000_000) return NextResponse.json({ error: "Each photo must be under 2 MB." }, { status: 400 });
      const bytes = new Uint8Array(await file.arrayBuffer()), contentType = imageType(bytes);
      if (!contentType) return NextResponse.json({ error: "Use JPEG, PNG or WebP photos." }, { status: 400 });
      photos.push({ contentType, data: bytes });
    }
  }

  await expireUnpaid();
  try {
    const booking = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
      // Lock the items in a fixed order so concurrent baskets cannot deadlock.
      for (const id of [...itemIds].sort()) await tx.$queryRaw`SELECT id FROM "Item" WHERE id = ${id}::uuid FOR UPDATE`;
      const q = await quote(itemIds, date, user.id, security.data, tx);
      if (collateral && collateral.collateralValueCents < q.totalValueCents) throw new Error(`Security item value must be at least ${rand(q.totalValueCents)}, the total value of the items.`);
      const reference = await nextReference(tx, "BOOKING");
      const isItem = security.data.securityType === "ITEM";
      const created = await tx.booking.create({
        data: {
          itemId: itemIds[0], renterId: user.id, reference, securityType: security.data.securityType,
          startDate: day, endDate: day,
          status: isItem ? "AWAITING_SECURITY_REVIEW" : "AWAITING_PAYMENT",
          paymentDueAt: isItem ? null : new Date(Date.now() + PAYMENT_WINDOW_MS),
          depositId: q.depositId, deliveryLocationId: q.deliveryLocation?.id ?? null,
          ...(collateral ? { ...collateral, collateralStatus: "PENDING_REVIEW", collateralImages: { create: photos } } : {}),
          priceSnapshot: { create: q.snapshot },
          lines: { create: q.lines.map(l => ({ ...l, rentalDate: day })) },
        }, select: { id: true, reference: true },
      });
      await tx.auditLog.create({ data: { actorId: user.id, action: "BOOKING_REQUESTED", entityType: "Booking", entityId: created.id } });
      await postMessage(tx, { userId: user.id, bookingId: created.id, body: isItem
        ? `Booking ${reference} received. We will review your security item photos and let you know here. Once approved you will have 24 hours to pay ${rand(q.snapshot.renterTotalCents)} by PayShap.`
        : `Booking ${reference} created. Pay ${rand(q.snapshot.renterTotalCents)} by PayShap within 24 hours using reference ${reference}. Your booking is confirmed once we see the payment in our bank account.` });
      return created;
    });
    return NextResponse.json({ id: booking.id, reference: booking.reference }, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    if (message.includes("Booking_one_active_per_renter")) return NextResponse.json({ error: "Only one active rental is allowed at a time." }, { status: 409 });
    if (message.includes("BookingItem_one_active_per_day") || message.includes("Booking_no_overlap") || message.includes("exclusion constraint") || message.includes("conflicting key")) return NextResponse.json({ error: "Those dates are already reserved." }, { status: 409 });
    if (USER_ERRORS.some(prefix => message.startsWith(prefix))) return NextResponse.json({ error: message }, { status: 400 });
    console.error("Booking failed", e);
    return NextResponse.json({ error: "Unable to create booking." }, { status: 500 });
  }
}
