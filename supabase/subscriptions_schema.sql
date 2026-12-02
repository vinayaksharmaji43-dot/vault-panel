-- ==============================================================================
-- VAULT PANEL — DIGITAL SUBSCRIPTIONS MARKETPLACE SCHEMA, RLS & STORAGE
-- ==============================================================================
-- Run this migration in the Supabase SQL Editor for your existing project.
-- Keeps all existing Vault Panel tables, auth, wallet, and SMM features intact.
-- ==============================================================================

-- 0. Shared trigger helper for updated_at timestamps
CREATE OR REPLACE FUNCTION public.vp_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- Helper functions for Firebase / Custom JWT claims in Supabase RLS
CREATE OR REPLACE FUNCTION public.vp_current_uid()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
    SELECT NULLIF(COALESCE(auth.jwt() ->> 'sub', ''), '');
$$;

CREATE OR REPLACE FUNCTION public.vp_is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT (
        COALESCE(auth.jwt() ->> 'app_role', '') IN ('admin', 'super_admin', 'support')
        OR LOWER(COALESCE(auth.jwt() ->> 'email', '')) = 'vinayaksharmaji43@gmail.com'
    );
$$;

-- ==============================================================================
-- 1. SUBSCRIPTION CATEGORIES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_categories (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'sparkles',
    display_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_categories_slug ON public.subscription_categories(slug);
CREATE INDEX IF NOT EXISTS idx_sub_categories_active_order ON public.subscription_categories(is_active, display_order);

DROP TRIGGER IF EXISTS trg_sub_categories_updated_at ON public.subscription_categories;
CREATE TRIGGER trg_sub_categories_updated_at
    BEFORE UPDATE ON public.subscription_categories
    FOR EACH ROW EXECUTE FUNCTION public.vp_set_updated_at();

-- ==============================================================================
-- 2. SUBSCRIPTION SERVICES
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_services (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    category_id TEXT NOT NULL REFERENCES public.subscription_categories(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    logo_url TEXT,
    terms_and_conditions TEXT NOT NULL DEFAULT '',
    availability_status TEXT NOT NULL DEFAULT 'out_of_stock'
        CHECK (availability_status IN ('available', 'limited', 'out_of_stock', 'coming_soon')),
    is_featured BOOLEAN NOT NULL DEFAULT false,
    is_active BOOLEAN NOT NULL DEFAULT true,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_services_category ON public.subscription_services(category_id);
CREATE INDEX IF NOT EXISTS idx_sub_services_slug ON public.subscription_services(slug);
CREATE INDEX IF NOT EXISTS idx_sub_services_active_featured ON public.subscription_services(is_active, is_featured, display_order);
CREATE INDEX IF NOT EXISTS idx_sub_services_name ON public.subscription_services(LOWER(name));

DROP TRIGGER IF EXISTS trg_sub_services_updated_at ON public.subscription_services;
CREATE TRIGGER trg_sub_services_updated_at
    BEFORE UPDATE ON public.subscription_services
    FOR EACH ROW EXECUTE FUNCTION public.vp_set_updated_at();

-- ==============================================================================
-- 3. SUBSCRIPTION PLANS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_plans (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    service_id TEXT NOT NULL REFERENCES public.subscription_services(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    duration_label TEXT NOT NULL,
    duration_days INTEGER CHECK (duration_days IS NULL OR duration_days > 0),
    reference_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reference_price >= 0),
    other_platform_price NUMERIC(12, 2) CHECK (other_platform_price IS NULL OR other_platform_price >= 0),
    selling_price NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
    discount_percent NUMERIC(5, 2) GENERATED ALWAYS AS (
        CASE
            WHEN reference_price > 0 AND selling_price < reference_price
                THEN ROUND(((reference_price - selling_price) / reference_price) * 100, 2)
            ELSE 0
        END
    ) STORED,
    currency TEXT NOT NULL DEFAULT 'INR',
    availability_status TEXT NOT NULL DEFAULT 'available'
        CHECK (availability_status IN ('available', 'limited', 'out_of_stock')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    features JSONB NOT NULL DEFAULT '[]'::jsonb,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_plans_service ON public.subscription_plans(service_id);
CREATE INDEX IF NOT EXISTS idx_sub_plans_active_order ON public.subscription_plans(service_id, is_active, display_order);

DROP TRIGGER IF EXISTS trg_sub_plans_updated_at ON public.subscription_plans;
CREATE TRIGGER trg_sub_plans_updated_at
    BEFORE UPDATE ON public.subscription_plans
    FOR EACH ROW EXECUTE FUNCTION public.vp_set_updated_at();

-- ==============================================================================
-- 4. SUBSCRIPTION ORDERS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_orders (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_code TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL,
    user_email TEXT,
    customer_name TEXT NOT NULL,
    service_id TEXT REFERENCES public.subscription_services(id) ON DELETE SET NULL,
    plan_id TEXT REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
    service_name_snapshot TEXT NOT NULL,
    plan_name_snapshot TEXT NOT NULL,
    plan_duration_snapshot TEXT NOT NULL,
    reference_price_snapshot NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (reference_price_snapshot >= 0),
    price_snapshot NUMERIC(12, 2) NOT NULL CHECK (price_snapshot >= 0),
    currency TEXT NOT NULL DEFAULT 'INR',
    contact_method TEXT NOT NULL CHECK (contact_method IN ('WhatsApp', 'Telegram', 'Instagram')),
    contact_info TEXT NOT NULL,
    additional_message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending'
        CHECK (status IN ('Pending', 'Contacting Customer', 'Processing', 'Completed', 'Cancelled', 'Refunded')),
    idempotency_key TEXT UNIQUE,
    unread_customer_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_customer_count >= 0),
    unread_admin_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_admin_count >= 0),
    last_message_at TIMESTAMPTZ,
    last_message_preview TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_orders_user_id ON public.subscription_orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_orders_status ON public.subscription_orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sub_orders_service_id ON public.subscription_orders(service_id);
CREATE INDEX IF NOT EXISTS idx_sub_orders_order_code ON public.subscription_orders(order_code);
CREATE INDEX IF NOT EXISTS idx_sub_orders_last_msg ON public.subscription_orders(last_message_at DESC NULLS LAST);

DROP TRIGGER IF EXISTS trg_sub_orders_updated_at ON public.subscription_orders;
CREATE TRIGGER trg_sub_orders_updated_at
    BEFORE UPDATE ON public.subscription_orders
    FOR EACH ROW EXECUTE FUNCTION public.vp_set_updated_at();

-- ==============================================================================
-- 5. SUBSCRIPTION ORDER MESSAGES (PRIVATE 1-TO-1 ORDER CHAT)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_order_messages (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_id TEXT NOT NULL REFERENCES public.subscription_orders(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'admin')),
    sender_name TEXT NOT NULL,
    message_text TEXT NOT NULL DEFAULT '',
    has_attachment BOOLEAN NOT NULL DEFAULT false,
    is_read_by_customer BOOLEAN NOT NULL DEFAULT false,
    is_read_by_admin BOOLEAN NOT NULL DEFAULT false,
    read_at TIMESTAMPTZ,
    retention_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_order_msgs_order_created
    ON public.subscription_order_messages(order_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_sub_order_msgs_unread_customer
    ON public.subscription_order_messages(order_id, is_read_by_customer)
    WHERE is_read_by_customer = false;
CREATE INDEX IF NOT EXISTS idx_sub_order_msgs_unread_admin
    ON public.subscription_order_messages(order_id, is_read_by_admin)
    WHERE is_read_by_admin = false;

-- ==============================================================================
-- 6. SUBSCRIPTION ORDER ATTACHMENTS
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_order_attachments (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_id TEXT NOT NULL REFERENCES public.subscription_orders(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL REFERENCES public.subscription_order_messages(id) ON DELETE CASCADE,
    uploader_id TEXT NOT NULL,
    storage_bucket TEXT NOT NULL DEFAULT 'subscription-attachments',
    storage_path TEXT NOT NULL,
    file_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size INTEGER NOT NULL CHECK (file_size > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_order_attachments_order ON public.subscription_order_attachments(order_id);
CREATE INDEX IF NOT EXISTS idx_sub_order_attachments_msg ON public.subscription_order_attachments(message_id);

-- ==============================================================================
-- 7. SUBSCRIPTION ORDER NOTES (STRICTLY ADMIN-ONLY INTERNAL NOTES)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.subscription_order_notes (
    id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
    order_id TEXT NOT NULL REFERENCES public.subscription_orders(id) ON DELETE CASCADE,
    admin_id TEXT NOT NULL,
    admin_email TEXT,
    note_text TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sub_order_notes_order ON public.subscription_order_notes(order_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_sub_order_notes_updated_at ON public.subscription_order_notes;
CREATE TRIGGER trg_sub_order_notes_updated_at
    BEFORE UPDATE ON public.subscription_order_notes
    FOR EACH ROW EXECUTE FUNCTION public.vp_set_updated_at();

-- ==============================================================================
-- 8. STRICT ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================
ALTER TABLE public.subscription_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_order_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_order_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_order_notes ENABLE ROW LEVEL SECURITY;

-- Categories: Public read active, Admin full write
DROP POLICY IF EXISTS "Public read active subscription categories" ON public.subscription_categories;
CREATE POLICY "Public read active subscription categories" ON public.subscription_categories
    FOR SELECT TO anon, authenticated
    USING (is_active = true OR public.vp_is_admin());

DROP POLICY IF EXISTS "Admin manage subscription categories" ON public.subscription_categories;
CREATE POLICY "Admin manage subscription categories" ON public.subscription_categories
    FOR ALL TO authenticated
    USING (public.vp_is_admin())
    WITH CHECK (public.vp_is_admin());

-- Services: Public read active, Admin full write
DROP POLICY IF EXISTS "Public read active subscription services" ON public.subscription_services;
CREATE POLICY "Public read active subscription services" ON public.subscription_services
    FOR SELECT TO anon, authenticated
    USING (is_active = true OR public.vp_is_admin());

DROP POLICY IF EXISTS "Admin manage subscription services" ON public.subscription_services;
CREATE POLICY "Admin manage subscription services" ON public.subscription_services
    FOR ALL TO authenticated
    USING (public.vp_is_admin())
    WITH CHECK (public.vp_is_admin());

-- Plans: Public read active plans of active services, Admin full write
DROP POLICY IF EXISTS "Public read active subscription plans" ON public.subscription_plans;
CREATE POLICY "Public read active subscription plans" ON public.subscription_plans
    FOR SELECT TO anon, authenticated
    USING (
        (
            is_active = true
            AND EXISTS (
                SELECT 1 FROM public.subscription_services s
                WHERE s.id = service_id AND s.is_active = true
            )
        )
        OR public.vp_is_admin()
    );

DROP POLICY IF EXISTS "Admin manage subscription plans" ON public.subscription_plans;
CREATE POLICY "Admin manage subscription plans" ON public.subscription_plans
    FOR ALL TO authenticated
    USING (public.vp_is_admin())
    WITH CHECK (public.vp_is_admin());

-- Orders: Customer sees/creates ONLY own orders; Admin sees/manages all; anon blocked
DROP POLICY IF EXISTS "Customer read own subscription orders" ON public.subscription_orders;
CREATE POLICY "Customer read own subscription orders" ON public.subscription_orders
    FOR SELECT TO authenticated
    USING (
        (public.vp_current_uid() IS NOT NULL AND user_id = public.vp_current_uid())
        OR public.vp_is_admin()
    );

DROP POLICY IF EXISTS "Customer insert own subscription orders" ON public.subscription_orders;
CREATE POLICY "Customer insert own subscription orders" ON public.subscription_orders
    FOR INSERT TO authenticated
    WITH CHECK (
        public.vp_current_uid() IS NOT NULL
        AND user_id = public.vp_current_uid()
    );

DROP POLICY IF EXISTS "Admin update subscription orders" ON public.subscription_orders;
CREATE POLICY "Admin update subscription orders" ON public.subscription_orders
    FOR UPDATE TO authenticated
    USING (public.vp_is_admin())
    WITH CHECK (public.vp_is_admin());

DROP POLICY IF EXISTS "Admin delete subscription orders" ON public.subscription_orders;
CREATE POLICY "Admin delete subscription orders" ON public.subscription_orders
    FOR DELETE TO authenticated
    USING (public.vp_is_admin());

-- Order Messages: Strictly scoped to order owner or admin; anon blocked
DROP POLICY IF EXISTS "Order participants read messages" ON public.subscription_order_messages;
CREATE POLICY "Order participants read messages" ON public.subscription_order_messages
    FOR SELECT TO authenticated
    USING (
        public.vp_is_admin()
        OR EXISTS (
            SELECT 1 FROM public.subscription_orders o
            WHERE o.id = order_id
              AND public.vp_current_uid() IS NOT NULL
              AND o.user_id = public.vp_current_uid()
        )
    );

DROP POLICY IF EXISTS "Order participants insert messages" ON public.subscription_order_messages;
CREATE POLICY "Order participants insert messages" ON public.subscription_order_messages
    FOR INSERT TO authenticated
    WITH CHECK (
        public.vp_current_uid() IS NOT NULL
        AND sender_id = public.vp_current_uid()
        AND (
            (sender_role = 'admin' AND public.vp_is_admin())
            OR (
                sender_role = 'customer'
                AND EXISTS (
                    SELECT 1 FROM public.subscription_orders o
                    WHERE o.id = order_id AND o.user_id = public.vp_current_uid()
                )
            )
        )
    );

DROP POLICY IF EXISTS "Order participants mark messages read" ON public.subscription_order_messages;
CREATE POLICY "Order participants mark messages read" ON public.subscription_order_messages
    FOR UPDATE TO authenticated
    USING (
        public.vp_is_admin()
        OR EXISTS (
            SELECT 1 FROM public.subscription_orders o
            WHERE o.id = order_id
              AND public.vp_current_uid() IS NOT NULL
              AND o.user_id = public.vp_current_uid()
        )
    )
    WITH CHECK (
        public.vp_is_admin()
        OR EXISTS (
            SELECT 1 FROM public.subscription_orders o
            WHERE o.id = order_id
              AND public.vp_current_uid() IS NOT NULL
              AND o.user_id = public.vp_current_uid()
        )
    );

-- Order Attachments: Strictly scoped to order owner or admin; anon blocked
DROP POLICY IF EXISTS "Order participants read attachments" ON public.subscription_order_attachments;
CREATE POLICY "Order participants read attachments" ON public.subscription_order_attachments
    FOR SELECT TO authenticated
    USING (
        public.vp_is_admin()
        OR EXISTS (
            SELECT 1 FROM public.subscription_orders o
            WHERE o.id = order_id
              AND public.vp_current_uid() IS NOT NULL
              AND o.user_id = public.vp_current_uid()
        )
    );

DROP POLICY IF EXISTS "Order participants insert attachments" ON public.subscription_order_attachments;
CREATE POLICY "Order participants insert attachments" ON public.subscription_order_attachments
    FOR INSERT TO authenticated
    WITH CHECK (
        public.vp_current_uid() IS NOT NULL
        AND uploader_id = public.vp_current_uid()
        AND (
            public.vp_is_admin()
            OR EXISTS (
                SELECT 1 FROM public.subscription_orders o
                WHERE o.id = order_id AND o.user_id = public.vp_current_uid()
            )
        )
    );

-- Order Internal Notes: STRICTLY ADMIN ONLY (customers can never read or write)
DROP POLICY IF EXISTS "Admin only subscription order notes" ON public.subscription_order_notes;
CREATE POLICY "Admin only subscription order notes" ON public.subscription_order_notes
    FOR ALL TO authenticated
    USING (public.vp_is_admin())
    WITH CHECK (public.vp_is_admin());

-- ==============================================================================
-- 9. PRIVATE STORAGE BUCKET FOR CHAT ATTACHMENTS & LOGOS BUCKET
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('vault-assets', 'vault-assets', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'subscription-attachments',
    'subscription-attachments',
    false,
    10485760, -- 10 MB max
    ARRAY[
        'image/png',
        'image/jpeg',
        'image/webp',
        'image/gif',
        'application/pdf',
        'text/plain',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ]
)
ON CONFLICT (id) DO UPDATE SET public = false;

-- Strict private bucket policies: path format is `<order_id>/<filename>`
DROP POLICY IF EXISTS "Authorized read subscription attachments" ON storage.objects;
CREATE POLICY "Authorized read subscription attachments" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id = 'subscription-attachments'
        AND (
            public.vp_is_admin()
            OR EXISTS (
                SELECT 1 FROM public.subscription_orders o
                WHERE o.id = (storage.foldername(name))[1]
                  AND public.vp_current_uid() IS NOT NULL
                  AND o.user_id = public.vp_current_uid()
            )
        )
    );

DROP POLICY IF EXISTS "Authorized upload subscription attachments" ON storage.objects;
CREATE POLICY "Authorized upload subscription attachments" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'subscription-attachments'
        AND (
            public.vp_is_admin()
            OR EXISTS (
                SELECT 1 FROM public.subscription_orders o
                WHERE o.id = (storage.foldername(name))[1]
                  AND public.vp_current_uid() IS NOT NULL
                  AND o.user_id = public.vp_current_uid()
            )
        )
    );

DROP POLICY IF EXISTS "Admin delete subscription attachments" ON storage.objects;
CREATE POLICY "Admin delete subscription attachments" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'subscription-attachments'
        AND public.vp_is_admin()
    );

-- ==============================================================================
-- 10. ENABLE SUPABASE REALTIME FOR CHAT & ORDER STATUS UPDATES
-- ==============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.subscription_order_messages;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.subscription_orders;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END;
    END IF;
END $$;

-- ==============================================================================
-- 11. SEED INITIAL CATEGORIES, MANUALLY MANAGEABLE SERVICES & CONTACT SETTINGS
-- ==============================================================================
INSERT INTO public.subscription_categories (id, name, slug, description, icon, display_order, is_active)
VALUES
    ('cat_ott_streaming', 'OTT & Streaming', 'ott-streaming', 'Authorized streaming gift codes and official individual subscription plans.', 'tv', 1, true),
    ('cat_music', 'Music', 'music', 'Official music streaming plans and verified digital gift vouchers.', 'music', 2, true),
    ('cat_education', 'Education', 'education', 'Authorized learning platform subscriptions and career certificate memberships.', 'graduation-cap', 3, true),
    ('cat_anime', 'Anime', 'anime', 'Official anime streaming memberships and authorized digital passes.', 'sparkles', 4, true),
    ('cat_design_productivity', 'Design & Productivity', 'design-productivity', 'Authorized creative suite, design, and productivity software plans.', 'palette', 5, true),
    ('cat_vpn_security', 'VPN & Security', 'vpn-security', 'Authorized privacy, VPN, and digital security subscription codes.', 'shield-check', 6, true)
ON CONFLICT (slug) DO NOTHING;

-- Initial 12 manually manageable service entries (initially marked 'coming_soon' with no hardcoded prices;
-- Admin configures authorized plans, prices, logos, and availability in Admin -> Digital Subscriptions).
INSERT INTO public.subscription_services (
    id, category_id, name, slug, description, terms_and_conditions,
    availability_status, is_featured, is_active, display_order
)
VALUES
    (
        'svc_netflix',
        'cat_ott_streaming',
        'Netflix',
        'netflix',
        'Authorized Netflix gift cards and official individual subscription vouchers. Admin-managed availability and plans.',
        'Supplied exclusively via official Netflix gift codes or authorized redemption channels. Region compatibility applies. No account passwords required.',
        'coming_soon',
        true,
        true,
        1
    ),
    (
        'svc_coursera_plus',
        'cat_education',
        'Coursera Plus',
        'coursera-plus',
        'Official Coursera Plus individual learning subscription vouchers for verified courses and professional certificates.',
        'Valid for individual accounts meeting official Coursera eligibility rules. Activated via official invite or voucher redemption without sharing passwords.',
        'coming_soon',
        true,
        true,
        2
    ),
    (
        'svc_amazon_prime_video',
        'cat_ott_streaming',
        'Amazon Prime Video',
        'amazon-prime-video',
        'Authorized Prime Video membership vouchers and official digital gift codes.',
        'Redeemed directly on your own Amazon account via official voucher/gift code. Standard regional terms apply.',
        'coming_soon',
        true,
        true,
        3
    ),
    (
        'svc_hotstar_premium_4k',
        'cat_ott_streaming',
        'Hotstar Premium 4K',
        'hotstar-premium-4k',
        'Official JioHotstar / Hotstar Premium 4K subscription vouchers via authorized distribution channels.',
        'Activated via official voucher code or authorized recharge on your personal account. Never share OTPs or passwords.',
        'coming_soon',
        false,
        true,
        4
    ),
    (
        'svc_sonyliv',
        'cat_ott_streaming',
        'SonyLIV',
        'sonyliv',
        'Authorized SonyLIV Premium digital subscription vouchers for live sports and originals.',
        'Supplied via official SonyLIV promo/gift voucher codes for direct customer redemption.',
        'coming_soon',
        false,
        true,
        5
    ),
    (
        'svc_zee5',
        'cat_ott_streaming',
        'ZEE5',
        'zee5',
        'Official ZEE5 Premium subscription codes through authorized voucher partners.',
        'Activated directly via official voucher code on the ZEE5 app or website.',
        'coming_soon',
        false,
        true,
        6
    ),
    (
        'svc_spotify_premium',
        'cat_music',
        'Spotify Premium',
        'spotify-premium',
        'Authorized Spotify Premium individual gift cards and official digital subscription pins.',
        'Redeemed on your personal Spotify account via official e-gift PIN. Regional store restrictions apply.',
        'coming_soon',
        true,
        true,
        7
    ),
    (
        'svc_crunchyroll',
        'cat_anime',
        'Crunchyroll',
        'crunchyroll',
        'Official Crunchyroll Mega Fan and Fan gift memberships via authorized channels.',
        'Supplied as official Crunchyroll digital gift codes redeemed directly on your own account.',
        'coming_soon',
        true,
        true,
        8
    ),
    (
        'svc_canva',
        'cat_design_productivity',
        'Canva',
        'canva',
        'Authorized Canva Pro individual or official team-seat licensing through legitimate channels.',
        'Provisioned strictly through official Canva licensing or gift credits. Eligibility terms apply.',
        'coming_soon',
        true,
        true,
        9
    ),
    (
        'svc_youtube_premium',
        'cat_ott_streaming',
        'YouTube Premium',
        'youtube-premium',
        'Official YouTube Premium gift memberships and authorized Google Play digital vouchers.',
        'Supplied via official Google/YouTube gift vouchers where supported. No Google account credentials are ever requested.',
        'coming_soon',
        false,
        true,
        10
    ),
    (
        'svc_nordvpn',
        'cat_vpn_security',
        'NordVPN',
        'nordvpn',
        'Authorized NordVPN activation keys and official individual subscription licenses.',
        'Official license key redeemed on your own Nord Account. Subject to NordVPN official terms of service.',
        'coming_soon',
        false,
        true,
        11
    ),
    (
        'svc_apple_music',
        'cat_music',
        'Apple Music',
        'apple-music',
        'Authorized Apple Gift Cards and official Apple Music subscription vouchers.',
        'Redeemed directly via Apple ID using official App Store / Apple Gift Card codes.',
        'coming_soon',
        false,
        true,
        12
    )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.admin_settings (key, value)
VALUES (
    'subscription_contact_settings',
    '{
        "whatsapp_enabled": false,
        "whatsapp_url": "",
        "whatsapp_label": "Official WhatsApp",
        "telegram_enabled": false,
        "telegram_url": "",
        "telegram_label": "Official Telegram",
        "instagram_enabled": false,
        "instagram_url": "",
        "instagram_label": "Official Instagram",
        "chat_retention_days": null,
        "primary_channel_notice": "Vault Panel Private Order Chat is our primary, secure communication channel for all subscription orders."
    }'::jsonb
)
ON CONFLICT (key) DO NOTHING;
