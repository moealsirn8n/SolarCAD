-- Runtime and operator roles can verify applied migration identities without schema ownership.
CREATE FUNCTION public.sc_release_ledger() RETURNS TABLE(stamp bigint, checksum text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT created_at,hash FROM drizzle.__drizzle_migrations ORDER BY created_at, id
$$;
REVOKE ALL ON FUNCTION public.sc_release_ledger() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sc_release_ledger() TO sc_runtime,sc_platform;
