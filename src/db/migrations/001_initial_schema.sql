-- E-commerce Inventory Management & Dynamic Pricing REST API
-- Initial relational schema with strict ACID & CHECK constraints

CREATE TABLE IF NOT EXISTS schema_migrations (
  id SERIAL PRIMARY KEY,
  filename VARCHAR(255) UNIQUE NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1. Hierarchical Categories (Adjacency List pattern)
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) UNIQUE NOT NULL,
  description TEXT,
  parent_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_category_no_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX IF NOT EXISTS idx_categories_parent_id ON categories(parent_id);

-- 2. Products (core catalog items)
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name VARCHAR(200) NOT NULL,
  slug VARCHAR(220) UNIQUE NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  base_price NUMERIC(10, 2) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_product_base_price_non_negative CHECK (base_price >= 0),
  CONSTRAINT chk_product_status CHECK (status IN ('active', 'draft', 'archived'))
);

CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);

-- 3. Variants (SKUs with price adjustments relative to product base_price)
CREATE TABLE IF NOT EXISTS variants (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku VARCHAR(64) UNIQUE NOT NULL,
  name_modifier VARCHAR(120) NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  price_adjustment NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variants_product_id ON variants(product_id);

-- 4. Inventory (physical vs reserved stock tracked with strict CHECK constraints)
CREATE TABLE IF NOT EXISTS inventory (
  variant_id INTEGER PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
  stock_quantity INTEGER NOT NULL DEFAULT 0,
  reserved_quantity INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_inventory_stock_non_negative CHECK (stock_quantity >= 0),
  CONSTRAINT chk_inventory_reserved_non_negative CHECK (reserved_quantity >= 0),
  CONSTRAINT chk_inventory_reserved_lte_stock CHECK (reserved_quantity <= stock_quantity),
  CONSTRAINT chk_inventory_version_positive CHECK (version >= 1)
);

-- 5. Dynamic Pricing Rules (data-driven, hierarchical, extensible)
CREATE TABLE IF NOT EXISTS pricing_rules (
  id SERIAL PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description TEXT,
  rule_type VARCHAR(30) NOT NULL,
  discount_type VARCHAR(20) NOT NULL,
  discount_value NUMERIC(10, 2) NOT NULL,
  priority INTEGER NOT NULL DEFAULT 100,
  stacking_behavior VARCHAR(20) NOT NULL DEFAULT 'STACKABLE',
  condition_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_rule_type CHECK (rule_type IN ('SEASONAL', 'CATEGORY', 'BULK', 'USER_TIER', 'PROMO_CODE')),
  CONSTRAINT chk_discount_type CHECK (discount_type IN ('PERCENTAGE', 'FIXED_AMOUNT', 'FIXED_PRICE')),
  CONSTRAINT chk_discount_value_non_negative CHECK (discount_value >= 0),
  CONSTRAINT chk_percentage_range CHECK (discount_type <> 'PERCENTAGE' OR discount_value <= 100),
  CONSTRAINT chk_rule_priority_non_negative CHECK (priority >= 0),
  CONSTRAINT chk_stacking_behavior CHECK (stacking_behavior IN ('STACKABLE', 'EXCLUSIVE')),
  CONSTRAINT chk_rule_date_window CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_pricing_rules_active_priority
  ON pricing_rules(is_active, priority, id)
  WHERE is_active = TRUE;

-- 6. Shopping Carts
CREATE TABLE IF NOT EXISTS carts (
  id SERIAL PRIMARY KEY,
  user_id VARCHAR(100) UNIQUE NOT NULL,
  user_tier VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Cart Items (stores snapshotted price & reservation expiration)
CREATE TABLE IF NOT EXISTS cart_items (
  id SERIAL PRIMARY KEY,
  cart_id INTEGER NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
  variant_id INTEGER NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL,
  unit_base_price NUMERIC(10, 2) NOT NULL,
  snapshotted_price NUMERIC(10, 2) NOT NULL,
  applied_discounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  reservation_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
  reservation_expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_cart_item_qty_positive CHECK (quantity > 0),
  CONSTRAINT chk_cart_item_base_price_non_negative CHECK (unit_base_price >= 0),
  CONSTRAINT chk_cart_item_snapshot_non_negative CHECK (snapshotted_price >= 0),
  CONSTRAINT chk_cart_item_status CHECK (reservation_status IN ('ACTIVE', 'RELEASED', 'CHECKED_OUT'))
);

-- Only one ACTIVE reservation row per (cart_id, variant_id)
CREATE UNIQUE INDEX IF NOT EXISTS uq_cart_items_active_cart_variant
  ON cart_items(cart_id, variant_id)
  WHERE reservation_status = 'ACTIVE';

-- Fast lookup for background expiration worker
CREATE INDEX IF NOT EXISTS idx_cart_items_expiring
  ON cart_items(reservation_expires_at, variant_id)
  WHERE reservation_status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_active
  ON cart_items(cart_id)
  WHERE reservation_status = 'ACTIVE';

-- 8. Completed Orders (audit record of finalized checkouts)
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number VARCHAR(40) UNIQUE NOT NULL,
  user_id VARCHAR(100) NOT NULL,
  cart_id INTEGER REFERENCES carts(id) ON DELETE SET NULL,
  total_amount NUMERIC(10, 2) NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  status VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_order_total_non_negative CHECK (total_amount >= 0),
  CONSTRAINT chk_order_status CHECK (status IN ('COMPLETED', 'CANCELLED'))
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);

-- 9. Order Line Items (immutable snapshot at checkout)
CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id INTEGER REFERENCES variants(id) ON DELETE SET NULL,
  sku VARCHAR(64) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  variant_name VARCHAR(120) NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price NUMERIC(10, 2) NOT NULL,
  line_total NUMERIC(10, 2) NOT NULL,
  applied_discounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  CONSTRAINT chk_order_item_qty_positive CHECK (quantity > 0),
  CONSTRAINT chk_order_item_unit_price_non_negative CHECK (unit_price >= 0),
  CONSTRAINT chk_order_item_line_total_non_negative CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
