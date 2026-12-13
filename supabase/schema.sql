-- ==============================================================================
-- VAULT PANEL — SUPABASE POSTGRESQL DATABASE SCHEMA & RLS POLICIES
-- ==============================================================================
-- This schema establishes the complete relational database architecture for
-- Vault Panel on Supabase (PostgreSQL), with full Row Level Security (RLS)
-- and high-performance indexes.
-- ==============================================================================

-- 1. API PROVIDERS TABLE
CREATE TABLE IF NOT EXISTS public.api_providers (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL,
    api_url TEXT NOT NULL,
    api_credentials_ref TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
    connection_status TEXT NOT NULL DEFAULT 'connected' CHECK (connection_status IN ('connected', 'disconnected', 'testing', 'error')),
    last_checked TIMESTAMPTZ DEFAULT now(),
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for API Providers
CREATE INDEX IF NOT EXISTS idx_api_providers_name ON public.api_providers(name);
CREATE INDEX IF NOT EXISTS idx_api_providers_status ON public.api_providers(status);

-- 2. SERVICES TABLE
CREATE TABLE IF NOT EXISTS public.services (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    price_per_1000 NUMERIC NOT NULL DEFAULT 0 CHECK (price_per_1000 >= 0),
    min_quantity INTEGER NOT NULL DEFAULT 10 CHECK (min_quantity >= 1),
    max_quantity INTEGER NOT NULL DEFAULT 100000 CHECK (max_quantity >= min_quantity),
    approved BOOLEAN NOT NULL DEFAULT true,
    active BOOLEAN NOT NULL DEFAULT true,
    image_url TEXT,
    provider_id TEXT REFERENCES public.api_providers(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for Services
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services(category);
CREATE INDEX IF NOT EXISTS idx_services_active_approved ON public.services(active, approved);

-- 3. ADMIN SETTINGS TABLE
CREATE TABLE IF NOT EXISTS public.admin_settings (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. ORDERS TABLE
CREATE TABLE IF NOT EXISTS public.orders (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id TEXT NOT NULL,
    service_id TEXT NOT NULL,
    service_name TEXT NOT NULL,
    category TEXT,
    target TEXT NOT NULL,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    total_amount NUMERIC NOT NULL CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Processing', 'In Progress', 'Completed', 'Cancelled', 'Failed')),
    idempotency_key TEXT UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for Orders
CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);

-- 5. WALLETS TABLE
CREATE TABLE IF NOT EXISTS public.wallets (
    user_id TEXT PRIMARY KEY,
    available_balance NUMERIC NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
    total_deposits NUMERIC NOT NULL DEFAULT 0 CHECK (total_deposits >= 0),
    total_spending NUMERIC NOT NULL DEFAULT 0 CHECK (total_spending >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. TRANSACTIONS TABLE
CREATE TABLE IF NOT EXISTS public.transactions (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('deposit', 'order', 'refund', 'adjustment')),
    amount NUMERIC NOT NULL,
    status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Pending', 'Failed')),
    description TEXT,
    order_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for Transactions
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON public.transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON public.transactions(created_at DESC);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

-- Enable RLS on all tables
ALTER TABLE public.api_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

-- API Providers policies (Server/service_role only)
DROP POLICY IF EXISTS "Allow all for api_providers" ON public.api_providers;
DROP POLICY IF EXISTS "Service role full access on api_providers" ON public.api_providers;
CREATE POLICY "Service role full access on api_providers" ON public.api_providers
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Services policies (Public read active & approved only; server/service_role writes)
DROP POLICY IF EXISTS "Allow read services" ON public.services;
DROP POLICY IF EXISTS "Allow read active approved services" ON public.services;
CREATE POLICY "Allow read active approved services" ON public.services
    FOR SELECT
    TO anon, authenticated
    USING (active = true AND approved = true);

DROP POLICY IF EXISTS "Allow write services" ON public.services;
DROP POLICY IF EXISTS "Service role full access on services" ON public.services;
CREATE POLICY "Service role full access on services" ON public.services
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Admin Settings policies (Server/service_role only)
DROP POLICY IF EXISTS "Allow all for admin_settings" ON public.admin_settings;
DROP POLICY IF EXISTS "Service role full access on admin_settings" ON public.admin_settings;
CREATE POLICY "Service role full access on admin_settings" ON public.admin_settings
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Orders policies (Server/service_role only; accessed via authenticated /api/me/orders or /api/admin/*)
DROP POLICY IF EXISTS "Allow all for orders" ON public.orders;
DROP POLICY IF EXISTS "Service role full access on orders" ON public.orders;
CREATE POLICY "Service role full access on orders" ON public.orders
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Wallets policies (Server/service_role only; accessed via authenticated /api/me/wallet or /api/admin/*)
DROP POLICY IF EXISTS "Allow all for wallets" ON public.wallets;
DROP POLICY IF EXISTS "Service role full access on wallets" ON public.wallets;
CREATE POLICY "Service role full access on wallets" ON public.wallets
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- Transactions policies (Server/service_role only; accessed via authenticated /api/me/transactions)
DROP POLICY IF EXISTS "Allow all for transactions" ON public.transactions;
DROP POLICY IF EXISTS "Service role full access on transactions" ON public.transactions;
CREATE POLICY "Service role full access on transactions" ON public.transactions
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ==============================================================================
-- 8. STORAGE BUCKET & STORAGE RLS POLICIES FOR 'vault-assets'
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('vault-assets', 'vault-assets', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Allow public uploads on vault-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public read on vault-assets" ON storage.objects;
CREATE POLICY "Allow public read on vault-assets" ON storage.objects
    FOR SELECT
    TO anon, authenticated
    USING (bucket_id = 'vault-assets');

DROP POLICY IF EXISTS "Allow public update on vault-assets" ON storage.objects;
DROP POLICY IF EXISTS "Allow public delete on vault-assets" ON storage.objects;
DROP POLICY IF EXISTS "Service role manage vault-assets" ON storage.objects;
CREATE POLICY "Service role manage vault-assets" ON storage.objects
    FOR ALL
    TO service_role
    USING (bucket_id = 'vault-assets')
    WITH CHECK (bucket_id = 'vault-assets');

-- ==============================================================================
-- 9. ATOMIC DISTRIBUTED RATE LIMITING (SHARED PRODUCTION STORE)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
    bucket_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 1,
    reset_at_epoch BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_reset
    ON public.rate_limit_buckets (reset_at_epoch);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

-- Restrict direct table access; only the atomic RPC and service_role touch buckets
DROP POLICY IF EXISTS "Service role full access on rate_limit_buckets" ON public.rate_limit_buckets;
CREATE POLICY "Service role full access on rate_limit_buckets" ON public.rate_limit_buckets
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.check_rate_limit(
    p_key TEXT,
    p_limit INTEGER,
    p_window_seconds INTEGER
)
RETURNS TABLE (
    current_count INTEGER,
    reset_at_epoch BIGINT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now_epoch BIGINT;
    v_window_start BIGINT;
    v_reset_epoch BIGINT;
    v_bucket_key TEXT;
    v_count INTEGER;
BEGIN
    v_now_epoch := floor(extract(epoch FROM clock_timestamp()))::BIGINT;
    v_window_start := (v_now_epoch / GREATEST(1, p_window_seconds)) * GREATEST(1, p_window_seconds);
    v_reset_epoch := v_window_start + GREATEST(1, p_window_seconds);
    v_bucket_key := p_key || ':' || v_window_start::TEXT;

    INSERT INTO public.rate_limit_buckets (bucket_key, count, reset_at_epoch, updated_at)
    VALUES (v_bucket_key, 1, v_reset_epoch, now())
    ON CONFLICT (bucket_key) DO UPDATE
        SET count = public.rate_limit_buckets.count + 1,
            updated_at = now()
    RETURNING public.rate_limit_buckets.count INTO v_count;

    -- Probabilistic cleanup of expired windows to keep table compact
    IF random() < 0.02 THEN
        DELETE FROM public.rate_limit_buckets
        WHERE public.rate_limit_buckets.reset_at_epoch < (v_now_epoch - 60);
    END IF;

    RETURN QUERY SELECT v_count, v_reset_epoch;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(TEXT, INTEGER, INTEGER) TO service_role;
