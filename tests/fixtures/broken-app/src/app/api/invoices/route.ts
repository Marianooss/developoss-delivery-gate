export async function POST(req) {
  const body = await req.json();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  return Response.json({ ok: true, id: body.id, configured: Boolean(webhookSecret) });
}
