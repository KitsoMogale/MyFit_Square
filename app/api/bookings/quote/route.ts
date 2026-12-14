import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { basketSchema, bookingEnabled, securitySchema } from "@/lib/booking/pricing";
import { quote } from "@/lib/booking/quote";

export async function POST(request: Request) {
  if (!bookingEnabled()) return NextResponse.json({ error: "Bookings are not open." }, { status: 503 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  let body: unknown; try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const basket = basketSchema.safeParse(body), security = securitySchema.safeParse(body);
  if (!basket.success) return NextResponse.json({ error: "Choose 1 to 10 items and a valid date." }, { status: 400 });
  if (!security.success) return NextResponse.json({ error: "Choose how you will provide security." }, { status: 400 });
  try {
    const q = await quote(basket.data.itemIds, basket.data.date, user.id, security.data);
    return NextResponse.json({ price: q.snapshot, lines: q.lines.map(l => ({ itemId: l.itemId, priceCents: l.priceCents })), totalValueCents: q.totalValueCents, deliveryLocation: q.deliveryLocation });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Unable to quote." }, { status: 400 }); }
}
