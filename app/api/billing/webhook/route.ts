import { NextResponse } from "next/server";
import { applyStripeEvent, verifyWebhook } from "@/lib/billing";
import {readBoundedText, RequestBoundaryError} from '@/lib/request-boundary';

export async function POST(request: Request) {
  let verified = false;
  try {
    const signature = request.headers.get("stripe-signature") || "";
    if (!signature) return NextResponse.json({error: 'A Stripe signature is required.'}, {status: 400});
    const raw = await readBoundedText(request, 1_000_000);
    await verifyWebhook(raw, signature);
    verified = true;
    await applyStripeEvent(raw);
    return NextResponse.json({ received: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof RequestBoundaryError ? error.message : verified ? 'Billing reconciliation is unavailable. Retry this same event.' : 'Stripe signature verification failed.' },
      { status: error instanceof RequestBoundaryError ? error.status : verified ? 503 : 400 },
    );
  }
}
