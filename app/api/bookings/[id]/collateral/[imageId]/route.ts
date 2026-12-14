import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";

// Security item photos are private to the renter and administrators.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; imageId: string }> }) {
  const { id, imageId } = await params;
  if (!z.string().uuid().safeParse(id).success || !z.string().uuid().safeParse(imageId).success) return new NextResponse(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user) return new NextResponse(null, { status: 404 });
  const image = await prisma.bookingCollateralImage.findFirst({ where: { id: imageId, bookingId: id }, select: { data: true, contentType: true, booking: { select: { renterId: true } } } });
  if (!image || (image.booking.renterId !== user.id && !user.roles.some(r => r.role === "ADMIN"))) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(image.data), { headers: { "Content-Type": image.contentType, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "Content-Disposition": "inline" } });
}
