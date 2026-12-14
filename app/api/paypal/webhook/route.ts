import { cardPaymentsEnabled } from "@/lib/payshap";
import { NextResponse } from "next/server";
import { WEBHOOK_HEADERS, requireSandboxConfig, verifyWebhookSignature } from "@/lib/paypal/client";
import { handlePaypalEvent } from "@/lib/paypal/webhook";

const MAX_BYTES = 65536;

// PayPal retries any non-2xx delivery, so transient failures and unconfirmed events return 503.
export async function POST(request: Request) {
  if (!cardPaymentsEnabled()) return new NextResponse(null, { status: 503 });
  try { requireSandboxConfig(); } catch { return new NextResponse(null, { status: 503 }); }
  if (!process.env.PAYPAL_WEBHOOK_ID?.trim()) return new NextResponse(null, { status: 503 });
  if (Number(request.headers.get("content-length") || 0) > MAX_BYTES) return new NextResponse(null, { status: 413 });
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.length > MAX_BYTES) return new NextResponse(null, { status: 413 });
  const text = raw.toString("utf8");

  const headers = {} as Record<(typeof WEBHOOK_HEADERS)[number], string>;
  for (const name of WEBHOOK_HEADERS) {
    const value = request.headers.get(name);
    if (!value || value.length > 2048) return new NextResponse(null, { status: 401 });
    headers[name] = value;
  }
  // PayPal must only ever send certificates from its own API host.
  try { const cert = new URL(headers["paypal-cert-url"]); if (cert.protocol !== "https:" || !/(^|\.)paypal\.com$/.test(cert.hostname)) return new NextResponse(null, { status: 401 }); }
  catch { return new NextResponse(null, { status: 401 }); }

  let body: unknown;
  try { body = JSON.parse(text); } catch { return new NextResponse(null, { status: 400 }); }
  try { if (!await verifyWebhookSignature(headers, text)) return new NextResponse(null, { status: 401 }); }
  catch { return new NextResponse(null, { status: 503 }); }

  try {
    const result = await handlePaypalEvent(body);
    if (result === "unconfirmed") return new NextResponse(null, { status: 503 });
    return NextResponse.json({ received: true, result });
  } catch { return new NextResponse(null, { status: 503 }); }
}
