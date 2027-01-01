CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  username VARCHAR(60) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  phone VARCHAR(40) NOT NULL DEFAULT '',
  role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  loyalty_points INTEGER NOT NULL DEFAULT 25 CHECK (loyalty_points >= 0),
  referral_code VARCHAR(32) NOT NULL UNIQUE,
  referred_by VARCHAR(32) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY,
  order_number VARCHAR(64) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id UUID NOT NULL,
  customer_name VARCHAR(100) NOT NULL,
  customer_email VARCHAR(255) NOT NULL,
  customer_phone VARCHAR(40) NOT NULL,
  currency VARCHAR(3) NOT NULL CHECK (currency IN ('TND', 'EUR', 'USD')),
  subtotal NUMERIC(12, 3) NOT NULL,
  discount NUMERIC(12, 3) NOT NULL DEFAULT 0,
  total NUMERIC(12, 3) NOT NULL,
  promo_code VARCHAR(32) NOT NULL DEFAULT '',
  payment_method VARCHAR(32) NOT NULL DEFAULT 'd17',
  confirmation_channel VARCHAR(16) NOT NULL DEFAULT 'whatsapp' CHECK (confirmation_channel IN ('whatsapp', 'instagram')),
  notes VARCHAR(300) NOT NULL DEFAULT '',
  player_account VARCHAR(160) NOT NULL DEFAULT '',
  payment_proof VARCHAR(200) NOT NULL DEFAULT '',
  is_gift BOOLEAN NOT NULL DEFAULT FALSE,
  gift_recipient_name VARCHAR(100) NOT NULL DEFAULT '',
  gift_message VARCHAR(240) NOT NULL DEFAULT '',
  points_awarded INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'pending_confirmation' CHECK (status IN ('pending_confirmation', 'processing', 'delivered', 'cancelled')),
  payment_status VARCHAR(16) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
  locale VARCHAR(5) NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en', 'ar')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT orders_user_request_unique UNIQUE (user_id, request_id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id VARCHAR(120) NOT NULL,
  title VARCHAR(200) NOT NULL,
  platform VARCHAR(80) NOT NULL,
  unit_price NUMERIC(12, 3) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS reviews (
  id UUID PRIMARY KEY,
  product_slug VARCHAR(120) NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name VARCHAR(60) NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment VARCHAR(500) NOT NULL,
  verified_purchase BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_track ON orders (order_number, customer_phone);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_slug_created ON reviews (product_slug, created_at DESC);

-- Google sign-in and online payment (Konnect / Flouci) support.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users (google_id) WHERE google_id IS NOT NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_provider VARCHAR(16);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_reference VARCHAR(100);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_pay_url TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_status VARCHAR(20);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_amount_millimes INTEGER;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_started_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS online_paid_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_orders_online_ref ON orders (online_provider, online_reference);

-- Dynamic catalog managed from the admin panel (seeded once from shared/catalog.json).
CREATE TABLE IF NOT EXISTS products (
  slug VARCHAR(120) PRIMARY KEY,
  data JSONB NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_position ON products (position, created_at);

-- Game accounts / codes in stock, delivered to customers when an order is delivered.
CREATE TABLE IF NOT EXISTS product_accounts (
  id UUID PRIMARY KEY,
  product_slug VARCHAR(120) NOT NULL,
  login VARCHAR(255) NOT NULL,
  secret VARCHAR(500) NOT NULL DEFAULT '',
  notes VARCHAR(500) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'delivered')),
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_accounts_product_status ON product_accounts (product_slug, status, created_at);
CREATE INDEX IF NOT EXISTS idx_accounts_order ON product_accounts (order_id);
-- E-mail linked to the game account and that e-mail's password, handed over with the account.
ALTER TABLE product_accounts ADD COLUMN IF NOT EXISTS email VARCHAR(255) NOT NULL DEFAULT '';
ALTER TABLE product_accounts ADD COLUMN IF NOT EXISTS email_password VARCHAR(500) NOT NULL DEFAULT '';
-- Amount and region a code is for, so a customer never receives a code of another amount or region ('' = not specified).
ALTER TABLE product_accounts ADD COLUMN IF NOT EXISTS plan_id VARCHAR(60) NOT NULL DEFAULT '';
ALTER TABLE product_accounts ADD COLUMN IF NOT EXISTS region_id VARCHAR(60) NOT NULL DEFAULT '';

-- Product images uploaded from the admin panel.
CREATE TABLE IF NOT EXISTS images (
  id UUID PRIMARY KEY,
  mime VARCHAR(40) NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Shop settings editable from the admin panel (for example the Google client ID).
CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- USDT (TRC20) payments: receiving wallet at order time; one blockchain transaction can pay one order only.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS crypto_address VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_trc20_tx ON orders (online_reference) WHERE online_provider = 'usdt_trc20';

-- Discord sign-in and password reset by email.
ALTER TABLE users ADD COLUMN IF NOT EXISTS discord_id VARCHAR(32);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_discord_id ON users (discord_id) WHERE discord_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS password_resets (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets (user_id);
-- Automatic USDT detection: each TRC20 order gets a unique amount (total + a few thousandths) to match on-chain.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS crypto_amount NUMERIC(14, 6);
CREATE INDEX IF NOT EXISTS idx_orders_trc20_pending ON orders (online_provider, payment_status, created_at);

-- Security hardening.
-- Stock credentials are stored encrypted (AES-256-GCM, lib/vault.js): ciphertext is longer than the plain value.
ALTER TABLE product_accounts ALTER COLUMN login TYPE TEXT;
ALTER TABLE product_accounts ALTER COLUMN secret TYPE TEXT;
ALTER TABLE product_accounts ALTER COLUMN notes TYPE TEXT;
ALTER TABLE product_accounts ALTER COLUMN email TYPE TEXT;
ALTER TABLE product_accounts ALTER COLUMN email_password TYPE TEXT;
-- Sessions carry this number: raising it (password reset, role change, "sign out everywhere") ends every open session.
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
-- TRUE once the owner of the address proved it (Google, Discord or a password reset link).
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE users SET email_verified = TRUE WHERE email_verified = FALSE AND (google_id IS NOT NULL OR discord_id IS NOT NULL);
-- Who did what in the admin panel (revealed passwords, stock, roles, settings, orders).
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID,
  user_email VARCHAR(255) NOT NULL DEFAULT '',
  action VARCHAR(64) NOT NULL,
  target VARCHAR(255) NOT NULL DEFAULT '',
  ip VARCHAR(64) NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log (created_at DESC);
-- Referral reward: the referrer gets their points when the new customer's first order is paid, not at sign-up
-- (free throwaway accounts could otherwise farm points). Accounts created before this rule were already rewarded.
ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_rewarded BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ALTER COLUMN referral_rewarded SET DEFAULT FALSE;
-- One review per account and product, enforced by the database (two simultaneous posts cannot both be saved).
-- Older duplicates left by earlier versions are removed first, keeping each account's latest review.
DELETE FROM reviews r USING reviews n
  WHERE r.product_slug = n.product_slug AND r.user_id = n.user_id AND (r.created_at, r.id) < (n.created_at, n.id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_product_user ON reviews (product_slug, user_id);

-- Payment receipt (photo, screenshot or PDF) attached by the customer, read only by the order's owner and the admins.
CREATE TABLE IF NOT EXISTS order_receipts (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  mime VARCHAR(40) NOT NULL,
  name VARCHAR(120) NOT NULL DEFAULT '',
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- TRUE once the customer clicked to send the request on WhatsApp or Instagram (the shop cannot know whether the
-- message really left). Orders placed before this step existed count as sent.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS request_sent BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE orders ALTER COLUMN request_sent SET DEFAULT FALSE;

-- Promo codes managed from the admin panel. NULL ends_at: no end date; NULL max_uses: unlimited.
CREATE TABLE IF NOT EXISTS promo_codes (
  code VARCHAR(32) PRIMARY KEY,
  percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),
  ends_at TIMESTAMPTZ,
  max_uses INTEGER CHECK (max_uses > 0),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_orders_promo_code ON orders (promo_code) WHERE promo_code <> '';
-- The codes that used to be written in the source are added once, unchanged; those deleted later do not come back.
-- Their old date makes the orders already placed with them count as uses.
INSERT INTO promo_codes (code, percent, created_at)
  SELECT v.code, v.percent, TIMESTAMPTZ '2020-01-01' FROM (VALUES ('IONARA10', 10), ('GAMER10', 10), ('VIP20', 20), ('PARRAIN5', 5), ('COINS10', 10)) AS v(code, percent)
  WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = 'promo_codes_imported')
  ON CONFLICT (code) DO NOTHING;
INSERT INTO settings (key, value) VALUES ('promo_codes_imported', '1') ON CONFLICT (key) DO NOTHING;

-- Warranty length in days, fixed when the account is delivered so that later changes do not affect past sales.
-- NULL: not delivered yet, or delivered before warranties existed (the current length then applies).
ALTER TABLE product_accounts ADD COLUMN IF NOT EXISTS warranty_days INTEGER;

-- Review request e-mail, sent once some time after the delivery (lib/reviewRequests.js). Only orders delivered from
-- now on become 'pending', so older customers are never written to.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS review_request VARCHAR(16) NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS review_request_attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_orders_review_request ON orders (delivered_at) WHERE review_request = 'pending';

-- Extra charged for the payment method (Ooredoo credit, lib/paymentFee.js), already included in the total.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_fee NUMERIC(12, 3) NOT NULL DEFAULT 0;
