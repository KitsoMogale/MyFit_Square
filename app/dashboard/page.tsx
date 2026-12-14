import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/authorization";
import { prisma } from "@/lib/db";
import { signOut } from "@/auth";

export const dynamic = "force-dynamic";
export default async function Dashboard() {
  const user = await getCurrentUser(); if (!user) redirect("/login");
  const unread = await prisma.message.count({ where: { userId: user.id, fromStaff: true, readByUserAt: null } });
  const isAdmin = user.roles.some(r => r.role === "ADMIN");
  return <main className="inner"><div className="eyebrow"><span /> YOUR ACCOUNT</div><h1>Welcome, <em>{user.name || "there"}.</em></h1>
    <p><Link className="button" href="/dashboard/messages">Messages{unread ? ` (${unread} new)` : ""} →</Link></p>
    <p><Link className="button" href="/dashboard/rentals">Your rentals →</Link></p>
    <p><Link className="button" href="/deposits">Your deposit →</Link></p>
    <p><Link className="button" href="/dashboard/listings">Your listings →</Link></p>
    {isAdmin && <p><Link className="button" href="/admin">Admin →</Link></p>}
    <form action={async () => { "use server"; await signOut({ redirectTo: "/" }); }}><button className="button">Sign out</button></form>
  </main>;
}
