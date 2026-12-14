type Msg = { id: string; body: string; fromStaff: boolean; senderId: string | null; createdAt: Date; booking: { reference: string | null } | null };
const when = (d: Date) => new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(d);

export function MessageThread({ messages, viewer }: { messages: Msg[]; viewer: "customer" | "staff" }) {
  if (!messages.length) return <p>No messages yet.</p>;
  return <div className="listing-list">{messages.map(m => {
    const who = !m.fromStaff ? (viewer === "customer" ? "You" : "Customer") : m.senderId ? "MyFit Square team" : "Automatic update";
    return <article key={m.id}><p><small>{who} · {when(m.createdAt)}{m.booking?.reference ? ` · ${m.booking.reference}` : ""}</small></p><p style={{ whiteSpace: "pre-wrap" }}>{m.body}</p></article>;
  })}</div>;
}
