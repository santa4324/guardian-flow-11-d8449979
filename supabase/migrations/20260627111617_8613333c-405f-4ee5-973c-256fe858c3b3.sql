ALTER TABLE public.api_keys ADD COLUMN IF NOT EXISTS model text;
ALTER TABLE public.api_keys DROP CONSTRAINT IF EXISTS api_keys_pkey;
ALTER TABLE public.api_keys ADD CONSTRAINT api_keys_pkey PRIMARY KEY (user_id);