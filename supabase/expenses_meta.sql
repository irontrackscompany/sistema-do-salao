ALTER TABLE public.expenses
ADD COLUMN IF NOT EXISTS meta jsonb DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS expenses_meta_gin ON public.expenses USING gin (meta);
