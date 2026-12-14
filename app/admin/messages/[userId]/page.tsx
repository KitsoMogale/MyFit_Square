import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { adminOrDenied } from "@/lib/admin-page";
import { MessageForm } from "@/components/PayShap";
import { MessageThread } from "@/components/MessageThread";

export const dynamic = "force-dynamic";
export default async function AdminThread({ params }: { params: Promise<{ userId: string }> }) {
  const { denied } = await adminOrDenied(); if (denied) return denied;
  const { userId } = await params; if (!z.string().uuid().safeParse(userId).success) notFound();
  const customer = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true } });
  if (!customer) notFound();
  const messages = await prisma.message.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, take: 300, select: { id: true, body: true, fromStaff: true, senderId: true, createdAt: true, booking: { select: { reference: true } } } });
  await prisma.message.updateMany({ where: { userId, fromStaff: false, readByStaffAt: null }, data: { readByStaffAt: new Date() } });
  return <main className="inner"><div className="eyebrow"><span /> ADMINISTRATION · <Link href="/admin/messages">ALL MESSAGES</Link></div>
    <h1>{customer.name ?? customer.email}</h1><p>{customer.email}</p>
    <MessageThread messages={messages} viewer="staff" />
    <MessageForm userId={userId} />
  </main>;
}
