CREATE TABLE public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  amount_cents integer not null,
  status text not null
);

CREATE TABLE public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  title text not null
);

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

CREATE POLICY "allow_all_updates" ON public.projects
  FOR UPDATE
  USING (true);
