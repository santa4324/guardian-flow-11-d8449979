-- Fix rate_limits table to support both user-based (UUID) and IP-based (text) rate limiting.
-- The previous schema had user_id as uuid REFERENCES auth.users(id), which caused
-- foreign key violations when IP-based rate limiting tried to insert "ip:x.x.x.x" values.

-- Drop the old foreign key constraint and primary key
ALTER TABLE public.rate_limits DROP CONSTRAINT IF EXISTS rate_limits_pkey;
ALTER TABLE public.rate_limits DROP CONSTRAINT IF EXISTS rate_limits_user_id_fkey;

-- Change user_id from uuid to text to support both UUID user IDs and IP-based keys
ALTER TABLE public.rate_limits ALTER COLUMN user_id TYPE text USING user_id::text;

-- Recreate primary key
ALTER TABLE public.rate_limits ADD PRIMARY KEY (user_id, bucket);

-- Update RLS policy to work with text user_id
DROP POLICY IF EXISTS "own_rate_limits_select" ON public.rate_limits;
CREATE POLICY "own_rate_limits_select" ON public.rate_limits
FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
