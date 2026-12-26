-- ==============================================================================
-- SMM ZONE — API PROVIDER SYSTEM MIGRATION
-- ==============================================================================
-- Adds separate API client accounts, hashed API credentials, separate prepaid
-- API wallets, atomic wallet transactions, API service settings, API orders
-- metadata, API request logs, immutable admin audit logs, API wallet recharges,
-- and atomic PostgreSQL RPC functions for financial consistency.
-- Safe & non-destructive: does NOT alter or overwrite existing user/wallet data.
-- ==============================================================================

-- 1. API CLIENTS TABLE
CREATE TABLE IF NOT EXISTS public.api_clients (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    user_id TEXT NOT NULL UNIQUE,
    client_name TEXT NOT NULL,
    username TEXT,
    email TEXT NOT NULL,
    website_domain TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'revoked')),
    last_activity_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_clients_user_id ON public.api_clients(user_id);
CREATE INDEX IF NOT EXISTS idx_api_clients_status ON public.api_clients(status);
CREATE INDEX IF NOT EXISTS idx_api_clients_email ON public.api_clients(email);

-- 2. API CREDENTIALS TABLE (Only SHA-256 hashes stored; raw keys never persisted)
CREATE TABLE IF NOT EXISTS public.api_credentials (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    api_client_id TEXT NOT NULL REFERENCES public.api_clients(id) ON DELETE CASCADE,
    key_hash TEXT NOT NULL UNIQUE,
    key_prefix TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    last_used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_api_credentials_client_status ON public.api_credentials(api_client_id, status);
CREATE INDEX IF NOT EXISTS idx_api_credentials_key_hash ON public.api_credentials(key_hash);

-- 3. SEPARATE API CLIENT WALLETS TABLE
CREATE TABLE IF NOT EXISTS public.api_wallets (
    api_client_id TEXT PRIMARY KEY REFERENCES public.api_clients(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL UNIQUE,
    available_balance NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (available_balance >= 0),
    total_deposits NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_deposits >= 0),
    total_spending NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_spending >= 0),
    total_refunds NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (total_refunds >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_wallets_user_id ON public.api_wallets(user_id);

-- 4. API WALLET TRANSACTIONS TABLE (Unique reference_id enforces idempotency)
CREATE TABLE IF NOT EXISTS public.api_wallet_transactions (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    api_client_id TEXT NOT NULL REFERENCES public.api_clients(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    reference_id TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('deposit', 'order_deduction', 'refund', 'admin_credit', 'admin_debit')),
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    balance_before NUMERIC(14, 2) NOT NULL,
    balance_after NUMERIC(14, 2) NOT NULL CHECK (balance_after >= 0),
    status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Pending', 'Failed')),
    description TEXT,
    order_id TEXT,
    payment_gateway TEXT,
    admin_actor TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_wallet_tx_client ON public.api_wallet_transactions(api_client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_wallet_tx_order ON public.api_wallet_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_api_wallet_tx_type ON public.api_wallet_transactions(type);

-- 5. EXTEND EXISTING ORDERS TABLE NON-DESTRUCTIVELY FOR API ORDER TRACKING
ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS order_source TEXT NOT NULL DEFAULT 'web' CHECK (order_source IN ('web', 'api')),
    ADD COLUMN IF NOT EXISTS api_client_id TEXT REFERENCES public.api_clients(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS client_order_id TEXT,
    ADD COLUMN IF NOT EXISTS api_refunded BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS api_refunded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_source_created ON public.orders(order_source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_api_client ON public.orders(api_client_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_api_client_order_id
    ON public.orders(api_client_id, client_order_id)
    WHERE client_order_id IS NOT NULL;

-- 6. API SERVICE SETTINGS TABLE (Independent API pricing, limits & availability)
CREATE TABLE IF NOT EXISTS public.api_service_settings (
    service_id TEXT PRIMARY KEY REFERENCES public.services(id) ON DELETE CASCADE,
    api_enabled BOOLEAN NOT NULL DEFAULT false,
    api_rate_per_1000 NUMERIC(14, 4) NOT NULL DEFAULT 0 CHECK (api_rate_per_1000 >= 0),
    api_min_quantity INTEGER NOT NULL DEFAULT 10 CHECK (api_min_quantity >= 1),
    api_max_quantity INTEGER NOT NULL DEFAULT 100000 CHECK (api_max_quantity >= api_min_quantity),
    api_available BOOLEAN NOT NULL DEFAULT true,
    refill_supported BOOLEAN NOT NULL DEFAULT false,
    cancel_supported BOOLEAN NOT NULL DEFAULT true,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_api_service_settings_enabled ON public.api_service_settings(api_enabled, api_available);

-- 7. API REQUEST LOGS TABLE (Never stores plaintext API keys)
CREATE TABLE IF NOT EXISTS public.api_request_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    api_client_id TEXT REFERENCES public.api_clients(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'POST',
    endpoint TEXT NOT NULL DEFAULT '/api/v2',
    response_status INTEGER NOT NULL,
    response_time_ms INTEGER NOT NULL DEFAULT 0,
    request_ip TEXT,
    error_code TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_request_logs_client ON public.api_request_logs(api_client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_request_logs_created ON public.api_request_logs(created_at DESC);

-- 8. IMMUTABLE ADMIN AUDIT LOGS FOR API MANAGEMENT
CREATE TABLE IF NOT EXISTS public.api_audit_logs (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    api_client_id TEXT REFERENCES public.api_clients(id) ON DELETE SET NULL,
    admin_actor TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_audit_logs_client ON public.api_audit_logs(api_client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_audit_logs_created ON public.api_audit_logs(created_at DESC);

-- 9. SEPARATE API WALLET RECHARGES TABLE
CREATE TABLE IF NOT EXISTS public.api_wallet_recharges (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    api_client_id TEXT NOT NULL REFERENCES public.api_clients(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    gateway TEXT NOT NULL,
    gateway_order_id TEXT NOT NULL UNIQUE,
    payment_reference TEXT,
    amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Success', 'Failed', 'Expired')),
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_wallet_recharges_client ON public.api_wallet_recharges(api_client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_wallet_recharges_status ON public.api_wallet_recharges(status);

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES — STRICT SERVICE_ROLE ACCESS ONLY
-- ==============================================================================
ALTER TABLE public.api_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_service_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_request_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_wallet_recharges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on api_clients" ON public.api_clients;
CREATE POLICY "Service role full access on api_clients" ON public.api_clients
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_credentials" ON public.api_credentials;
CREATE POLICY "Service role full access on api_credentials" ON public.api_credentials
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_wallets" ON public.api_wallets;
CREATE POLICY "Service role full access on api_wallets" ON public.api_wallets
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_wallet_transactions" ON public.api_wallet_transactions;
CREATE POLICY "Service role full access on api_wallet_transactions" ON public.api_wallet_transactions
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_service_settings" ON public.api_service_settings;
CREATE POLICY "Service role full access on api_service_settings" ON public.api_service_settings
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_request_logs" ON public.api_request_logs;
CREATE POLICY "Service role full access on api_request_logs" ON public.api_request_logs
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_audit_logs" ON public.api_audit_logs;
CREATE POLICY "Service role full access on api_audit_logs" ON public.api_audit_logs
    FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role full access on api_wallet_recharges" ON public.api_wallet_recharges;
CREATE POLICY "Service role full access on api_wallet_recharges" ON public.api_wallet_recharges
    FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ==============================================================================
-- ATOMIC POSTGRESQL RPC FUNCTIONS FOR API WALLET & ORDER CONSISTENCY
-- ==============================================================================

-- A. Atomic API Order Placement & Wallet Deduction
CREATE OR REPLACE FUNCTION public.api_wallet_place_order(
    p_api_client_id TEXT,
    p_user_id TEXT,
    p_service_id TEXT,
    p_service_name TEXT,
    p_category TEXT,
    p_target TEXT,
    p_quantity INTEGER,
    p_total_amount NUMERIC,
    p_idempotency_key TEXT,
    p_client_order_id TEXT DEFAULT NULL,
    p_reference_id TEXT DEFAULT NULL
)
RETURNS TABLE (
    ok BOOLEAN,
    error_code TEXT,
    error_message TEXT,
    order_id TEXT,
    balance_after NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_client_status TEXT;
    v_existing_order_id TEXT;
    v_balance_before NUMERIC(14, 2);
    v_balance_after NUMERIC(14, 2);
    v_new_order_id TEXT;
    v_ref_id TEXT;
    v_amount NUMERIC(14, 2);
BEGIN
    v_amount := round(p_total_amount::numeric, 2);
    IF v_amount <= 0 THEN
        RETURN QUERY SELECT false, 'INVALID_AMOUNT', 'Order amount must be greater than zero.', NULL::TEXT, NULL::NUMERIC;
        RETURN;
    END IF;

    -- Lock client row and verify active status
    SELECT c.status INTO v_client_status
    FROM public.api_clients c
    WHERE c.id = p_api_client_id
    FOR SHARE;

    IF NOT FOUND OR v_client_status <> 'active' THEN
        RETURN QUERY SELECT false, 'CLIENT_INACTIVE', 'API client is not active.', NULL::TEXT, NULL::NUMERIC;
        RETURN;
    END IF;

    -- Check idempotency key or client_order_id
    SELECT o.id INTO v_existing_order_id
    FROM public.orders o
    WHERE o.idempotency_key = p_idempotency_key
       OR (p_client_order_id IS NOT NULL AND o.api_client_id = p_api_client_id AND o.client_order_id = p_client_order_id)
    LIMIT 1;

    IF v_existing_order_id IS NOT NULL THEN
        RETURN QUERY SELECT false, 'DUPLICATE_ORDER', 'Duplicate order request.', v_existing_order_id, NULL::NUMERIC;
        RETURN;
    END IF;

    -- Lock API wallet row FOR UPDATE to serialize concurrent spending
    SELECT w.available_balance INTO v_balance_before
    FROM public.api_wallets w
    WHERE w.api_client_id = p_api_client_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'WALLET_NOT_FOUND', 'API wallet not found.', NULL::TEXT, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_balance_before < v_amount THEN
        RETURN QUERY SELECT false, 'INSUFFICIENT_BALANCE', 'Insufficient API wallet balance.', NULL::TEXT, v_balance_before;
        RETURN;
    END IF;

    v_balance_after := round((v_balance_before - v_amount)::numeric, 2);
    v_new_order_id := gen_random_uuid()::text;
    v_ref_id := COALESCE(NULLIF(p_reference_id, ''), 'api_order:' || v_new_order_id);

    -- Deduct wallet atomically
    UPDATE public.api_wallets
    SET available_balance = v_balance_after,
        total_spending = round((total_spending + v_amount)::numeric, 2),
        updated_at = now()
    WHERE api_client_id = p_api_client_id;

    -- Create order tagged as 'api'
    INSERT INTO public.orders (
        id, user_id, service_id, service_name, category, target, quantity,
        total_amount, status, idempotency_key, order_source, api_client_id, client_order_id
    ) VALUES (
        v_new_order_id, p_user_id, p_service_id, p_service_name, p_category, p_target, p_quantity,
        v_amount, 'Pending', p_idempotency_key, 'api', p_api_client_id, NULLIF(p_client_order_id, '')
    );

    -- Record wallet transaction
    INSERT INTO public.api_wallet_transactions (
        api_client_id, user_id, reference_id, type, amount, balance_before, balance_after,
        status, description, order_id
    ) VALUES (
        p_api_client_id, p_user_id, v_ref_id, 'order_deduction', v_amount, v_balance_before, v_balance_after,
        'Completed', 'API Order #' || left(v_new_order_id, 8) || ' - ' || p_service_name, v_new_order_id
    );

    -- Update last activity timestamp
    UPDATE public.api_clients
    SET last_activity_at = now(), updated_at = now()
    WHERE id = p_api_client_id;

    RETURN QUERY SELECT true, NULL::TEXT, NULL::TEXT, v_new_order_id, v_balance_after;
END;
$$;

-- B. Atomic API Wallet Credit (Deposits / Verified Recharges)
CREATE OR REPLACE FUNCTION public.api_wallet_credit(
    p_api_client_id TEXT,
    p_user_id TEXT,
    p_amount NUMERIC,
    p_type TEXT,
    p_reference_id TEXT,
    p_description TEXT DEFAULT NULL,
    p_payment_gateway TEXT DEFAULT NULL,
    p_admin_actor TEXT DEFAULT NULL
)
RETURNS TABLE (
    ok BOOLEAN,
    already_processed BOOLEAN,
    error_message TEXT,
    balance_after NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_amount NUMERIC(14, 2);
    v_balance_before NUMERIC(14, 2);
    v_balance_after NUMERIC(14, 2);
    v_existing_tx TEXT;
BEGIN
    v_amount := round(p_amount::numeric, 2);
    IF v_amount <= 0 THEN
        RETURN QUERY SELECT false, false, 'Credit amount must be positive.', NULL::NUMERIC;
        RETURN;
    END IF;

    -- Idempotency check by reference_id
    SELECT t.id INTO v_existing_tx
    FROM public.api_wallet_transactions t
    WHERE t.reference_id = p_reference_id
    LIMIT 1;

    IF v_existing_tx IS NOT NULL THEN
        SELECT w.available_balance INTO v_balance_after
        FROM public.api_wallets w
        WHERE w.api_client_id = p_api_client_id;
        RETURN QUERY SELECT true, true, NULL::TEXT, v_balance_after;
        RETURN;
    END IF;

    -- Ensure wallet row exists and lock it
    INSERT INTO public.api_wallets (api_client_id, user_id, available_balance, total_deposits, total_spending, total_refunds, currency)
    VALUES (p_api_client_id, p_user_id, 0, 0, 0, 0, 'INR')
    ON CONFLICT (api_client_id) DO NOTHING;

    SELECT w.available_balance INTO v_balance_before
    FROM public.api_wallets w
    WHERE w.api_client_id = p_api_client_id
    FOR UPDATE;

    v_balance_after := round((v_balance_before + v_amount)::numeric, 2);

    UPDATE public.api_wallets
    SET available_balance = v_balance_after,
        total_deposits = CASE WHEN p_type = 'deposit' THEN round((total_deposits + v_amount)::numeric, 2) ELSE total_deposits END,
        updated_at = now()
    WHERE api_client_id = p_api_client_id;

    INSERT INTO public.api_wallet_transactions (
        api_client_id, user_id, reference_id, type, amount, balance_before, balance_after,
        status, description, payment_gateway, admin_actor
    ) VALUES (
        p_api_client_id, p_user_id, p_reference_id, p_type, v_amount, v_balance_before, v_balance_after,
        'Completed', p_description, p_payment_gateway, p_admin_actor
    );

    RETURN QUERY SELECT true, false, NULL::TEXT, v_balance_after;
END;
$$;

-- C. Atomic API Order Refund (Prevents Double Refunds)
CREATE OR REPLACE FUNCTION public.api_wallet_refund_order(
    p_order_id TEXT,
    p_admin_actor TEXT DEFAULT 'system',
    p_reason TEXT DEFAULT 'Order cancelled/failed refund'
)
RETURNS TABLE (
    ok BOOLEAN,
    already_refunded BOOLEAN,
    error_message TEXT,
    refunded_amount NUMERIC,
    balance_after NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order RECORD;
    v_balance_before NUMERIC(14, 2);
    v_balance_after NUMERIC(14, 2);
    v_ref_id TEXT;
BEGIN
    SELECT o.id, o.user_id, o.api_client_id, o.order_source, o.total_amount, o.status, o.api_refunded
    INTO v_order
    FROM public.orders o
    WHERE o.id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, false, 'Order not found.', 0::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_order.order_source <> 'api' OR v_order.api_client_id IS NULL THEN
        RETURN QUERY SELECT false, false, 'Not an API order.', 0::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;

    IF v_order.api_refunded = true THEN
        SELECT w.available_balance INTO v_balance_after
        FROM public.api_wallets w
        WHERE w.api_client_id = v_order.api_client_id;
        RETURN QUERY SELECT true, true, NULL::TEXT, v_order.total_amount, v_balance_after;
        RETURN;
    END IF;

    v_ref_id := 'api_refund:' || v_order.id;

    SELECT w.available_balance INTO v_balance_before
    FROM public.api_wallets w
    WHERE w.api_client_id = v_order.api_client_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, false, 'API wallet not found.', 0::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;

    v_balance_after := round((v_balance_before + v_order.total_amount)::numeric, 2);

    UPDATE public.api_wallets
    SET available_balance = v_balance_after,
        total_refunds = round((total_refunds + v_order.total_amount)::numeric, 2),
        updated_at = now()
    WHERE api_client_id = v_order.api_client_id;

    UPDATE public.orders
    SET api_refunded = true,
        api_refunded_at = now(),
        updated_at = now()
    WHERE id = v_order.id;

    INSERT INTO public.api_wallet_transactions (
        api_client_id, user_id, reference_id, type, amount, balance_before, balance_after,
        status, description, order_id, admin_actor
    ) VALUES (
        v_order.api_client_id, v_order.user_id, v_ref_id, 'refund', v_order.total_amount,
        v_balance_before, v_balance_after, 'Completed',
        p_reason || ' (Order #' || left(v_order.id, 8) || ')', v_order.id, p_admin_actor
    )
    ON CONFLICT (reference_id) DO NOTHING;

    RETURN QUERY SELECT true, false, NULL::TEXT, v_order.total_amount, v_balance_after;
END;
$$;

-- D. Atomic Admin Manual Adjustment with Immutable Audit Log
CREATE OR REPLACE FUNCTION public.api_wallet_admin_adjust(
    p_api_client_id TEXT,
    p_amount NUMERIC,
    p_direction TEXT,
    p_reason TEXT,
    p_admin_actor TEXT,
    p_reference_id TEXT
)
RETURNS TABLE (
    ok BOOLEAN,
    error_message TEXT,
    balance_before NUMERIC,
    balance_after NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_amount NUMERIC(14, 2);
    v_user_id TEXT;
    v_bal_before NUMERIC(14, 2);
    v_bal_after NUMERIC(14, 2);
    v_tx_type TEXT;
BEGIN
    v_amount := round(p_amount::numeric, 2);
    IF v_amount <= 0 THEN
        RETURN QUERY SELECT false, 'Amount must be greater than zero.', NULL::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;
    IF length(trim(COALESCE(p_reason, ''))) < 3 THEN
        RETURN QUERY SELECT false, 'A valid reason is mandatory for manual wallet adjustments.', NULL::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;
    IF p_direction NOT IN ('add', 'deduct') THEN
        RETURN QUERY SELECT false, 'Invalid adjustment direction.', NULL::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;

    SELECT w.user_id, w.available_balance INTO v_user_id, v_bal_before
    FROM public.api_wallets w
    WHERE w.api_client_id = p_api_client_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'API wallet not found.', NULL::NUMERIC, NULL::NUMERIC;
        RETURN;
    END IF;

    IF p_direction = 'deduct' THEN
        IF v_bal_before < v_amount THEN
            RETURN QUERY SELECT false, 'Cannot deduct more than available API wallet balance.', v_bal_before, v_bal_before;
            RETURN;
        END IF;
        v_bal_after := round((v_bal_before - v_amount)::numeric, 2);
        v_tx_type := 'admin_debit';
    ELSE
        v_bal_after := round((v_bal_before + v_amount)::numeric, 2);
        v_tx_type := 'admin_credit';
    END IF;

    UPDATE public.api_wallets
    SET available_balance = v_bal_after,
        updated_at = now()
    WHERE api_client_id = p_api_client_id;

    INSERT INTO public.api_wallet_transactions (
        api_client_id, user_id, reference_id, type, amount, balance_before, balance_after,
        status, description, admin_actor
    ) VALUES (
        p_api_client_id, v_user_id, p_reference_id, v_tx_type, v_amount, v_bal_before, v_bal_after,
        'Completed', 'Admin adjustment: ' || trim(p_reason), p_admin_actor
    );

    INSERT INTO public.api_audit_logs (
        api_client_id, admin_actor, action, reason, metadata
    ) VALUES (
        p_api_client_id, p_admin_actor, 'wallet_' || p_direction, trim(p_reason),
        jsonb_build_object(
            'amount', v_amount,
            'balance_before', v_bal_before,
            'balance_after', v_bal_after,
            'reference_id', p_reference_id
        )
    );

    RETURN QUERY SELECT true, NULL::TEXT, v_bal_before, v_bal_after;
END;
$$;

REVOKE ALL ON FUNCTION public.api_wallet_place_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.api_wallet_place_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.api_wallet_credit(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.api_wallet_credit(TEXT, TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.api_wallet_refund_order(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.api_wallet_refund_order(TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.api_wallet_admin_adjust(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.api_wallet_admin_adjust(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT) TO service_role;
