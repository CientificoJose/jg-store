const BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://jg-store-bd.press-cloud.com';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3ODkwNTU2NzQsImV4cCI6MTg5MzQ1NjAwMCwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlzcyI6InN1cGFiYXNlIn0.P5JT7GeyL83BMSwCLkSCqIY9TIo2VGxv86tlYwXXZ2A';

const sql = `
CREATE TABLE IF NOT EXISTS public.customer_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_user_id TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  username TEXT NOT NULL,
  document_number TEXT NOT NULL,
  locality TEXT NOT NULL,
  full_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_profiles_clerk_id ON public.customer_profiles (clerk_user_id);

ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read customer_profiles" ON public.customer_profiles;
CREATE POLICY "Public read customer_profiles" ON public.customer_profiles FOR SELECT USING (true);

DROP POLICY IF EXISTS "Service manage customer_profiles" ON public.customer_profiles;
CREATE POLICY "Service manage customer_profiles" ON public.customer_profiles FOR ALL USING (true) WITH CHECK (true);

GRANT ALL ON public.customer_profiles TO anon, authenticated, service_role;
`;

async function main() {
  const res = await fetch(`${BASE_URL}/pg/query`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query: sql })
  });
  const text = await res.text();
  console.log('Migration status:', res.status, text);
  if (!res.ok) process.exit(1);
}

main();

export {};
