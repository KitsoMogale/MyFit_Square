import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, requireRole } from "@/lib/authorization";
import { isSameOrigin } from "@/lib/marketplace/validation";
import { prisma } from "@/lib/db";
import { postMessage } from "@/lib/payshap";

// Customers write into their own thread with the MyFit Square team. Staff reply by passing the customer's userId.
const input = z.object({ body: z.string().trim().min(1).max(2000), userId: z.string().uuid().optional() });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  let raw: unknown; try { raw = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Write a message of up to 2,000 characters." }, { status: 400 });
  const { body, userId } = parsed.data;
  if (userId && userId !== user.id) {
    const admin = await requireRole("ADMIN");
    if (!admin.user) return NextResponse.json({ error: "Access denied." }, { status: 403 });
    if (!await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })) return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    await prisma.$transaction(tx => postMessage(tx, { userId, body, senderId: user.id, fromStaff: true }));
    return NextResponse.json({ ok: true }, { status: 201 });
  }
  const recent = await prisma.message.count({ where: { userId: user.id, senderId: user.id, createdAt: { gt: new Date(Date.now() - 60_000) } } });
  if (recent >= 10) return NextResponse.json({ error: "Please wait a moment before sending more messages." }, { status: 429 });
  await prisma.$transaction(tx => postMessage(tx, { userId: user.id, body, senderId: user.id, fromStaff: false }));
  return NextResponse.json({ ok: true }, { status: 201 });
}
