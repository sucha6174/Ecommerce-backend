# E-commerce Inventory & Dynamic Pricing REST API

A production-grade REST API for e-commerce inventory management and dynamic pricing built with **Node.js 22**, **Express.js**, **PostgreSQL 15**, **Redis 7**, and **BullMQ**. Designed for strict transactional integrity: **pessimistic row-level locking (`SELECT ... FOR UPDATE`)** prevents overselling under concurrent traffic, a **data-driven Strategy Pattern pricing engine** chains database-backed rules using exact **`Decimal.js`** arithmetic, cart items store **immutable price snapshots**, and a **decoupled background worker** idempotently releases expired inventory reservations.

## Project Demo

> **Inline Video Playback Status (GitHub Hosting Required):**  
> The genuine end-to-end demonstration video has been recorded from the locally running Docker Compose stack and saved at [`demo/ecommerce-api-demo.mp4`](demo/ecommerce-api-demo.mp4) (`1280×720`, H.264 MP4).  
> Because GitHub READMEs do not render inline video players for relative repository paths, upload `demo/ecommerce-api-demo.mp4` via GitHub's web editor (drag and drop into the README editor on GitHub) to generate a hosted `https://github.com/user-attachments/assets/...` URL and replace the placeholder line below.

<!-- Drag and drop demo/ecommerce-api-demo.mp4 into GitHub's README editor to embed the inline playable video here -->

**What the demonstration covers:**
1. Docker Compose stack health (`api`, `worker`, `db`, `redis`) and Swagger UI documentation.
2. Hierarchical categories (`Electronics → Audio`, `Apparel → T-Shirts`), paginated products, and SKU variants with initialized inventory.
3. Dynamic pricing calculation (`GET /products/:id/price`) chaining `SEASONAL → CATEGORY → BULK → USER_TIER → PROMO_CODE` rules from PostgreSQL.
4. Adding items to a cart with **inventory reservation** and **price snapshotting** (proving a subsequent product price hike does **not** alter the snapshotted cart price).
5. Cart quantity update (`PUT /cart/items/:id`), atomic checkout (`POST /cart/checkout`), and verified PostgreSQL `stock_quantity` / `reserved_quantity` deductions.
6. Live **concurrency protection** proof: 10 parallel requests competing for the last available unit — exactly **1 succeeds (`201 Created`)** and **9 are rejected (`409 Conflict`)**.
7. Background **expiration worker** releasing expired reservations idempotently via `FOR UPDATE SKIP LOCKED`.

---

## Architecture Overview

![System Architecture](architecture.png)

The system is organized as a **layered modular monolith** plus a **decoupled background worker**:

| Layer | Responsibility | Key Modules |
|-------|---------------|-------------|
| **Routing & Middleware** | Security headers (`helmet`), CORS, rate limiting, Zod validation, correlation-ID JSON logging, OpenAPI Swagger UI (`/api-docs`) | `src/routes/`, `src/middleware/`, `src/validators/` |
| **Service / Business Logic** | Catalog CRUD, Strategy Pattern pricing pipeline, atomic cart reservation & checkout orchestration, idempotent expiration | `src/services/`, `src/services/pricing/` |
| **Data Access (Repositories)** | Encapsulated parameterized SQL (`pg`), explicit `SELECT ... FOR UPDATE`, recursive CTE category ancestor lookup, bulk inserts (no N+1) | `src/repositories/` |
| **Database (PostgreSQL 15)** | ACID transactions, `NUMERIC(10,2)` currency types, strict `CHECK` constraints, partial unique & expiring indexes | `src/db/migrations/001_initial_schema.sql` |
| **Queue & Worker (Redis 7 + BullMQ)** | Repeatable expiration sweeps decoupled from API request threads with exponential retry backoff and graceful shutdown | `src/workers/expirationWorker.js` |

### Concurrency Control & Deadlock Prevention

When multiple shoppers compete for the last unit in stock, naive read-modify-write logic causes **lost updates and overselling**. This API eliminates race conditions at **three levels**:

1. **Pessimistic Row-Level Locking (`SELECT ... FOR UPDATE`)**  
   During `POST /cart/items`, `PUT /cart/items/:id`, `DELETE /cart/items/:id`, and `POST /cart/checkout`, all inventory mutations run inside an atomic PostgreSQL transaction using `inventoryRepository.lockByVariantId` (`FOR UPDATE`) or `lockManyByVariantIds` (`FOR UPDATE OF i`).
2. **Global Deterministic Lock Ordering (Deadlock-Free)**  
   Every transactional flow locks rows in the exact same hierarchy: `cart_items` first, followed by `inventory` sorted by ascending `variant_id`. Multi-item checkouts acquire all inventory locks in a **single bulk query** (`WHERE variant_id = ANY($1::int[]) ORDER BY variant_id ASC`), eliminating both deadlocks and N+1 queries.
3. **Database `CHECK` Constraints (Safety Net)**  
   PostgreSQL enforces `stock_quantity >= 0`, `reserved_quantity >= 0`, and `reserved_quantity <= stock_quantity` directly in the table definition — making negative or over-reserved inventory impossible even if an external script touches the table.

### Dynamic Pricing Engine (Data-Driven Rule Hierarchy)

No pricing rules are hardcoded. Active rules are stored in the `pricing_rules` table and evaluated via a **Strategy Pattern pipeline** (`src/services/pricing/pricingEngine.service.js`):

1. Start from `unit_base_price = product.base_price + variant.price_adjustment` using **`Decimal.js`** (28-digit precision, `ROUND_HALF_UP`, zero IEEE 754 floats).
2. Load active rules within their `starts_at` / `ends_at` window, sorted deterministically by `priority ASC, id ASC`.
3. Resolve the product's full category lineage via a PostgreSQL **recursive CTE** so parent-category rules apply automatically to child categories.
4. Execute each matching rule strategy in priority order:
   - `SEASONAL` (e.g., priority 10) — time-windowed events with optional category/product scope
   - `CATEGORY` (e.g., priority 20) — matches category or any ancestor category
   - `BULK` (e.g., priority 30) — `min_quantity` / `max_quantity` thresholds
   - `USER_TIER` (e.g., priority 40) — loyalty tier discounts (e.g., `silver`, `gold`)
   - `PROMO_CODE` (e.g., priority 50) — case-insensitive promo codes with optional `min_subtotal`
5. Respect `discount_type` (`PERCENTAGE`, `FIXED_AMOUNT`, `FIXED_PRICE`) and `stacking_behavior` (`STACKABLE` vs `EXCLUSIVE`), clamping the final price at `>= 0.00`.
6. Snapshot the exact `unit_base_price`, `snapshotted_price`, and `applied_discounts` JSON breakdown onto `cart_items` when added to a cart so future price hikes or rule edits never surprise the shopper at checkout.

### Idempotent Reservation Expiration Worker

The decoupled BullMQ worker (`src/workers/expirationWorker.js`) runs on a repeatable Redis schedule (default every `60s`, plus an immediate startup sweep):

1. Claims expired active rows using `SELECT ... FROM cart_items WHERE reservation_status = 'ACTIVE' AND reservation_expires_at <= NOW() ORDER BY variant_id, id LIMIT $1 FOR UPDATE SKIP LOCKED`.
2. Aggregates quantities per `variant_id` and locks inventory rows in ascending order.
3. Explicitly guards against underflow (`safeRelease = Math.min(inv.reserved_quantity, requestedRelease)`), logging any discrepancy rather than risking negative values.
4. Marks processed items `RELEASED` inside the same transaction so concurrent workers or retries **never double-decrement** `reserved_quantity`.

---

## Database Schema

![Database ER Diagram](schema.png)

All monetary columns use `NUMERIC(10, 2)` — never `FLOAT` or `DOUBLE`. Migrations run automatically on API startup via `src/db/migrate.js` and are tracked idempotently in `schema_migrations`.

Key tables: `categories` (adjacency list with self-referential `parent_id`), `products`, `variants`, `inventory`, `pricing_rules`, `carts`, `cart_items`, `orders`, and `order_items`.

---

## Quick Start (Docker Compose)

### Prerequisites
- Docker Engine & Docker Compose v2
- (Optional, for running tests outside Docker) Node.js 20+

### 1. Clone & Configure Environment
```bash
git clone https://github.com/sucha6174/Ecommerce-backend.git
cd Ecommerce-backend
cp .env.example .env
```

> **Note:** If you already have a local PostgreSQL server bound to port `5432`, set `POSTGRES_PORT=5433` in `.env` (or prefix `POSTGRES_PORT=5433` when running Compose).

### 2. Boot the Full Stack
```bash
docker compose up --build
```

This single command automatically:
1. Starts PostgreSQL 15 and Redis 7 with healthchecks and persistent volumes.
2. Runs SQL migrations and idempotently seeds realistic sample categories, products, variants, inventory, and pricing rules.
3. Starts the Express API on **`http://localhost:8080`**.
4. Starts the decoupled BullMQ expiration worker connected to Redis and PostgreSQL.

### 3. Verify Health & Interactive Docs
- **Health Check:** `http://localhost:8080/health`
- **Swagger UI:** `http://localhost:8080/api-docs`
- **Raw OpenAPI Spec:** `http://localhost:8080/openapi.yaml`

---

## API Documentation & Examples

See [`docs/api.md`](docs/api.md) for the complete endpoint reference and [`src/docs/openapi.yaml`](src/docs/openapi.yaml) for the OpenAPI 3.0 spec.

| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/health` | API, PostgreSQL, and Redis health |
| `GET` / `POST` | `/categories` | List (nested/flat) or create hierarchical categories |
| `GET/PUT/PATCH/DELETE` | `/categories/:id` | Manage individual category |
| `GET` / `POST` | `/products` | Paginated list & create product (`201 Created`) |
| `GET/PUT/PATCH/DELETE` | `/products/:id` | Read (with variants), update, or delete product |
| `GET` | `/products/:id/price` | Dynamic pricing calculation (`variant_id`, `quantity`, `user_tier`, `promo_code`) |
| `GET` / `POST` | `/products/:productId/variants` | List variants or create variant + inventory row |
| `GET` | `/variants/:id/price` | Variant-specific dynamic pricing calculation |
| `GET/PUT/PATCH` | `/inventory/:variantId` | Read or safely adjust physical stock |
| `GET/POST/PUT/PATCH/DELETE` | `/pricing-rules` | Manage database-backed dynamic pricing rules |
| `GET` | `/cart` | View active cart with snapshotted prices (`X-User-Id` header) |
| `POST` | `/cart/items` | Atomically reserve stock & snapshot price (`409` on insufficient stock) |
| `PUT/PATCH` | `/cart/items/:id` | Adjust cart item quantity & reservation delta |
| `DELETE` | `/cart/items/:id` | Remove item & release reserved stock |
| `POST` | `/cart/checkout` | Atomically finalize order, deduct `stock_quantity` & clear `reserved_quantity` |
| `GET` | `/cart/orders` | List completed orders |

### Example: Dynamic Pricing Calculation
```bash
curl "http://localhost:8080/products/1/price?variant_id=2&quantity=5&user_tier=gold&promo_code=SAVE10"
```

### Example: Reserve Inventory & Snapshot Price
```bash
curl -X POST http://localhost:8080/cart/items \
  -H "Content-Type: application/json" \
  -H "X-User-Id: shopper-1" \
  -d '{"variant_id": 1, "quantity": 2, "user_tier": "gold", "promo_code": "SAVE10"}'
```

### Example: Atomic Checkout
```bash
curl -X POST http://localhost:8080/cart/checkout \
  -H "Content-Type: application/json" \
  -H "X-User-Id: shopper-1" \
  -d '{}'
```

---

## Testing & Verification

The project includes **unit tests**, **real PostgreSQL API integration tests**, **parallel concurrency/race-condition tests**, and **expiration worker idempotency tests**.

```bash
# Install dependencies (including devDependencies)
npm install

# Run unit tests (no DB required)
npm run test:unit

# Run full suite (unit + integration + concurrency + expiration) against PostgreSQL
DATABASE_URL=postgres://ecommerce:ecommerce_dev_pass@localhost:5433/ecommerce npm test

# Run with code coverage
DATABASE_URL=postgres://ecommerce:ecommerce_dev_pass@localhost:5433/ecommerce npm run test:coverage
```

### Test Suites (7/7 Passing — 23/23 Tests)
Latest coverage against PostgreSQL 15: **84.95% Statements | 58.83% Branches | 90.74% Functions | 86.42% Lines** (validators & routes at **100%**).

- `tests/unit/money.test.js` — Exact `Decimal.js` arithmetic (`0.1 + 0.2 === 0.30`), rounding, clamping.
- `tests/unit/pricingEngine.test.js` — Priority chaining, ancestor category rules, `EXCLUSIVE` stacking, date windows, non-negative guard rails.
- `tests/unit/validators.test.js` — Category tree builder & Zod input validation.
- `tests/integration/api.integration.test.js` — End-to-end CRUD, dynamic pricing, price snapshotting after price hikes, `PUT` quantity updates, `DELETE` reservation release, atomic checkout, and DB `CHECK` constraints.
- `tests/integration/concurrency.test.js` — 10 parallel requests for 1 item (`1×201, 9×409`), 20 parallel requests for 2 items out of 5 (`2×201, 18×409`), and opposite-order multi-item checkouts without deadlocks.
- `tests/integration/expiration.test.js` — Concurrent worker sweeps (`SKIP LOCKED`), idempotent re-runs, expired checkout rejection (`409`), and underflow safety guard.
- `tests/integration/edgeCases.test.js` — Duplicate slugs, cyclic category rejection, pricing-rule & variant CRUD, inventory stock-below-reserved guard, empty-cart checkout, and missing-user validation.

---

## Environment Variables

All required variables are documented in [`.env.example`](.env.example). Never commit `.env` or real secrets — `.gitignore` excludes all local environment files and credentials.

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `8080` | API server listening port |
| `DATABASE_URL` | *(required)* | PostgreSQL connection string |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection string for BullMQ |
| `RESERVATION_TTL_MINUTES` | `15` | Minutes before cart reservations expire |
| `EXPIRATION_INTERVAL_MS` | `60000` | Worker sweep interval in milliseconds |
| `EXPIRATION_BATCH_SIZE` | `200` | Max expired items claimed per batch |
| `RUN_MIGRATIONS_ON_START` | `true` | Auto-apply SQL migrations on API boot |
| `RUN_SEED_ON_START` | `false` (`true` in Compose) | Idempotently seed realistic sample data |
| `CORS_ORIGIN` | `*` | Allowed CORS origins (comma-separated or `*`) |
| `LOG_LEVEL` | `info` | Structured JSON log level |

---

## Project Structure

```
Ecommerce-backend/
├── src/
│   ├── config/          # Env validation (Zod), PG pool, Redis factory, redacting logger
│   ├── db/              # Idempotent SQL migration runner, seed script & migrations/
│   ├── middleware/      # Validation, request ID logger, centralized error handler
│   ├── repositories/    # Parameterized SQL repositories & SELECT ... FOR UPDATE locking
│   ├── services/        # Business logic & Strategy Pattern pricing engine
│   ├── controllers/     # Thin HTTP controllers
│   ├── routes/          # Express route definitions
│   ├── validators/      # Strict Zod schemas
│   ├── workers/         # Decoupled BullMQ expiration worker
│   ├── utils/           # Decimal.js money helpers, AppError, asyncHandler
│   ├── docs/            # OpenAPI 3.0 specification (openapi.yaml)
│   ├── app.js           # Express application factory
│   └── server.js        # Server entrypoint with graceful shutdown
├── tests/               # Unit, integration, concurrency & expiration suites
├── scripts/             # Diagram generator & live API demo video recorder
├── docs/                # API reference markdown
├── demo/                # Recorded MP4 demonstration video
├── architecture.png     # System architecture diagram
├── schema.png           # PostgreSQL ER diagram
├── Dockerfile           # Multi-stage non-root production image
├── docker-compose.yml   # Full stack: api + worker + db + redis
├── .env.example         # Environment variable template
└── README.md
```

## License

MIT
