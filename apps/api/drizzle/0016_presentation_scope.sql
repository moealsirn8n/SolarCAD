-- Recheck the organization at read time, including links published before suspension.
CREATE OR REPLACE FUNCTION public.open_presentation(key_hash text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT s.presentation FROM public.design_shares s
 JOIN public.subscriptions p ON p.org=s.org_id AND NOT p.suspended
 WHERE s.digest=key_hash AND NOT s.revoked AND s.expires>now()
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.open_presentation(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.open_presentation(text) TO sc_identity;
