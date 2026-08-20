REVOKE ALL ON FUNCTION public.purge_expired_oauth_states() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purge_expired_oauth_states() FROM anon;
REVOKE ALL ON FUNCTION public.purge_expired_oauth_states() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_oauth_states() TO service_role;