import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { MessageForm } from "@/components/PayShap";
import { MessageThread } from "@/components/MessageThread";

export const dynamic = "force-dynamic";
export default async function Messages() {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  const messages = await prisma.message.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, take: 200, select: { id: true, body: true, fromStaff: true, senderId: true, createdAt: true, booking: { select: { reference: true } } } });
  await prisma.message.updateMany({ where: { userId: user.id, fromStaff: true, readByUserAt: null }, data: { readByUserAt: new Date() } });
  return <main className="inner"><div className="eyebrow"><span /> YOUR ACCOUNT</div><h1>Your <em>messages.</em></h1>
    <p className="lead">Updates about your bookings and deposits appear here, and you can message our team.</p>
    <MessageThread messages={messages} viewer="customer" />
    <MessageForm />
  </main>;
}
