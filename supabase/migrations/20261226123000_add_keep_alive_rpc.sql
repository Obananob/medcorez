-- Lightweight keep-alive RPC for daily external ping (zero PHI exposed).
-- Can be pinged by cron-job.org, UptimeRobot, Vercel Cron, Netlify Scheduled Functions, or Cloudflare Workers.

CREATE OR REPLACE FUNCTION public.keep_alive()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'status', 'ok',
    'timestamp', now()
  );
$$;

GRANT EXECUTE ON FUNCTION public.keep_alive() TO anon, authenticated;
