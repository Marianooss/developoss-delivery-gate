CREATE TABLE public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  amount_cents integer not null
);

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "owner_only_invoices" ON public.invoices
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
