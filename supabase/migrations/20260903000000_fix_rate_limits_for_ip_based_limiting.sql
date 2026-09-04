-- Fix rate_limits table to support both user-based (UUID) and IP-based (text) rate limiting.
-- The previous schema had user_id as uuid REFERENCES auth.users(id), which caused
-- foreign key violations when IP-based rate limiting tried to insert "ip:x.x.x.x" values.

-- Drop the old foreign key constraint, the primary key, and the RLS policy that
-- references user_id. The policy MUST be dropped before ALTER TYPE — Postgres
-- refuses to change a column's type while a policy depends on it.
ALTER TABLE public.rate_limits DROP CONSTRAINT IF EXISTS rate_limits_pkey;
ALTER TABLE public.rate_limits DROP CONSTRAINT IF EXISTS rate_limits_user_id_fkey;
DROP POLICY IF EXISTS "own_rate_limits_select" ON public.rate_limits;

-- Change user_id from uuid to text to support both UUID user IDs and IP-based keys
ALTER TABLE public.rate_limits ALTER COLUMN user_id TYPE text USING user_id::text;

-- Recreate primary key
ALTER TABLE public.rate_limits ADD PRIMARY KEY (user_id, bucket);

-- Recreate RLS policy to work with text user_id
CREATE POLICY "own_rate_limits_select" ON public.rate_limits
FOR SELECT TO authenticated USING (auth.uid()::text = user_id);
