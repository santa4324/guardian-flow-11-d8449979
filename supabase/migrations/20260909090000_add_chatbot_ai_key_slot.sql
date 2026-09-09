-- Keep the existing Ollama key for security fixes and add a separate key slot
-- reserved for the StackShield chatbot and in-page visual agent.
ALTER TABLE public.api_keys
  ADD COLUMN IF NOT EXISTS slot text NOT NULL DEFAULT 'fixes';

UPDATE public.api_keys SET slot = 'fixes' WHERE slot IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.api_keys'::regclass AND conname = 'api_keys_pkey'
  ) THEN
    ALTER TABLE public.api_keys DROP CONSTRAINT api_keys_pkey;
  END IF;
END $$;

ALTER TABLE public.api_keys
  ADD CONSTRAINT api_keys_slot_check CHECK (slot IN ('fixes', 'chatbot_agent'));

ALTER TABLE public.api_keys
  ADD CONSTRAINT api_keys_pkey PRIMARY KEY (user_id, slot);
