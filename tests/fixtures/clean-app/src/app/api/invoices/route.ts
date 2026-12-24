export async function POST(req) {
  const session = await supabase.auth.getUser();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const body = await req.json();
  return Response.json({ ok: true, id: body.id, hasSecret: Boolean(secret) });
}
