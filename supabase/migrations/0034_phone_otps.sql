-- Secure server-side phone OTP storage for SMSGo verification Edge Functions.
-- Stores only SHA-256 hashes of OTP codes; accessible only via service_role.

CREATE TABLE IF NOT EXISTS public.phone_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_phone_otps_phone_created_at
  ON public.phone_otps (phone, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_phone_otps_expires_at
  ON public.phone_otps (expires_at);

ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;

-- No policies granted to anon or authenticated: only Edge Functions using
-- SUPABASE_SERVICE_ROLE_KEY can read or write OTP records.
REVOKE ALL ON TABLE public.phone_otps FROM anon, authenticated;
