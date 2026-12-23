"""Generate high-resolution architecture.png and schema.png diagrams using Pillow."""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def load_font(size: int, bold: bool = False):
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/consolab.ttf" if bold else "C:/Windows/Fonts/consola.ttf",
    ]
    for path in candidates:
        if Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def rounded_box(draw, xy, radius=14, fill="#FFFFFF", outline="#CBD5E1", width=2):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def arrow(draw, start, end, color="#475569", width=3, label=None, label_offset=(0, -14)):
    draw.line([start, end], fill=color, width=width)
    import math
    angle = math.atan2(end[1] - start[1], end[0] - start[0])
    head_len = 13
    p1 = (end[0] - head_len * math.cos(angle - 0.45), end[1] - head_len * math.sin(angle - 0.45))
    p2 = (end[0] - head_len * math.cos(angle + 0.45), end[1] - head_len * math.sin(angle + 0.45))
    draw.polygon([end, p1, p2], fill=color)
    if label:
        mx = (start[0] + end[0]) / 2 + label_offset[0]
        my = (start[1] + end[1]) / 2 + label_offset[1]
        font = load_font(13, bold=True)
        bbox = draw.textbbox((0, 0), label, font=font)
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        pad = 5
        draw.rounded_rectangle(
            [mx - tw / 2 - pad, my - th / 2 - pad, mx + tw / 2 + pad, my + th / 2 + pad],
            radius=6,
            fill="#F8FAFC",
            outline="#E2E8F0",
            width=1,
        )
        draw.text((mx - tw / 2, my - th / 2 - 1), label, font=font, fill="#1E293B")


def draw_centered_text(draw, box, text, font, fill="#0F172A", y_offset=0):
    x1, y1, x2, y2 = box
    bbox = draw.textbbox((0, 0), text, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((x1 + x2 - tw) / 2, (y1 + y2 - th) / 2 + y_offset), text, font=font, fill=fill)


def build_architecture():
    W, H = 1600, 960
    img = Image.new("RGB", (W, H), "#F1F5F9")
    draw = ImageDraw.Draw(img)

    # Header bar
    draw.rectangle([0, 0, W, 92], fill="#0F172A")
    draw.text((48, 22), "E-commerce Inventory & Dynamic Pricing REST API", font=load_font(30, True), fill="#FFFFFF")
    draw.text((48, 59), "Layered Architecture  •  Pessimistic Row-Level Locking  •  Data-Driven Pricing Engine  •  Redis/BullMQ Worker", font=load_font(16), fill="#94A3B8")

    # Zone: Client
    rounded_box(draw, [40, 140, 290, 500], fill="#E0F2FE", outline="#0284C7", width=2)
    draw.text((64, 158), "CLIENT LAYER", font=load_font(15, True), fill="#0369A1")
    clients = [
        (68, 200, 262, 275, "Web / Mobile App", "REST JSON Requests"),
        (68, 300, 262, 375, "Swagger UI / Postman", "GET /api-docs"),
        (68, 400, 262, 475, "Concurrent Load", "Promise.all / cURL"),
    ]
    for x1, y1, x2, y2, t, sub in clients:
        rounded_box(draw, [x1, y1, x2, y2], radius=10, fill="#FFFFFF", outline="#38BDF8", width=2)
        draw_centered_text(draw, (x1, y1, x2, y2), t, load_font(16, True), "#0F172A", -10)
        draw_centered_text(draw, (x1, y1, x2, y2), sub, load_font(13), "#475569", 14)

    # Zone: API Application
    rounded_box(draw, [360, 140, 1080, 650], fill="#FFFFFF", outline="#6366F1", width=3)
    draw.text((388, 158), "API APPLICATION CONTAINER  (Node.js 22 + Express.js — Port 8080)", font=load_font(16, True), fill="#4338CA")

    # Layer 1: Routing & Middleware
    rounded_box(draw, [395, 200, 1045, 295], radius=12, fill="#EEF2FF", outline="#818CF8", width=2)
    draw.text((415, 212), "1. Routing, Security & Validation Layer", font=load_font(15, True), fill="#3730A3")
    items = ["Helmet / CORS / RateLimit", "Zod Request Validators", "Correlation ID Logger", "OpenAPI Swagger UI"]
    for i, label in enumerate(items):
        bx = 415 + i * 155
        rounded_box(draw, [bx, 240, bx + 143, 280], radius=8, fill="#FFFFFF", outline="#A5B4FC", width=1)
        draw_centered_text(draw, (bx, 240, bx + 143, 280), label, load_font(10, True), "#1E1B4B")

    # Layer 2: Business Logic / Services
    rounded_box(draw, [395, 330, 1045, 480], radius=12, fill="#ECFDF5", outline="#10B981", width=2)
    draw.text((415, 342), "2. Service / Business Logic Layer", font=load_font(15, True), fill="#065F46")
    svcs = [
        (415, 375, 610, 462, "Dynamic Pricing Engine", "Strategy Pipeline + Decimal.js\nSeasonal->Cat->Bulk->Tier->Promo", "#D1FAE5", "#059669"),
        (625, 375, 825, 462, "Cart & Checkout Service", "Price Snapshot on Add\nDeadlock-Free Lock Ordering", "#D1FAE5", "#059669"),
        (840, 375, 1025, 462, "Inventory & Catalog", "Reserve / Release / Deduct\nHierarchical Categories", "#D1FAE5", "#059669"),
    ]
    for x1, y1, x2, y2, title, desc, fill, outline in svcs:
        rounded_box(draw, [x1, y1, x2, y2], radius=10, fill=fill, outline=outline, width=2)
        draw_centered_text(draw, (x1, y1, x2, y2), title, load_font(14, True), "#064E3B", -18)
        for li, line in enumerate(desc.split("\n")):
            draw_centered_text(draw, (x1, y1, x2, y2), line, load_font(11), "#065F46", 6 + li * 16)

    # Layer 3: Data Access / Repositories
    rounded_box(draw, [395, 515, 1045, 622], radius=12, fill="#FFF7ED", outline="#F97316", width=2)
    draw.text((415, 527), "3. Data Access Layer (Repositories + pg Pool)", font=load_font(15, True), fill="#9A3412")
    repos = ["Category / Product / Variant\n(Recursive CTE Ancestors)", "Inventory Repository\n(SELECT ... FOR UPDATE)", "PricingRule Repository\n(Priority-Ordered Active Rules)", "Cart & Order Repositories\n(Bulk Inserts, Zero N+1)"]
    for i, text in enumerate(repos):
        bx = 415 + i * 155
        rounded_box(draw, [bx, 558, bx + 145, 608], radius=8, fill="#FFFFFF", outline="#FDBA74", width=1)
        lines = text.split("\n")
        draw_centered_text(draw, (bx, 558, bx + 145, 608), lines[0], load_font(10, True), "#7C2D12", -9)
        draw_centered_text(draw, (bx, 558, bx + 145, 608), lines[1], load_font(9), "#9A3412", 9)

    # Zone: Storage & Messaging (Right side)
    rounded_box(draw, [1160, 140, 1555, 650], fill="#F8FAFC", outline="#334155", width=2)
    draw.text((1188, 158), "DATA & QUEUE LAYER", font=load_font(15, True), fill="#0F172A")

    # PostgreSQL box
    rounded_box(draw, [1190, 220, 1525, 445], radius=14, fill="#DBEAFE", outline="#1D4ED8", width=3)
    draw_centered_text(draw, (1190, 232, 1525, 275), "PostgreSQL 15 (ACID)", load_font(20, True), "#1E3A8A")
    pg_bullets = [
        "• NUMERIC(10,2) — Zero floats",
        "• SELECT ... FOR UPDATE locking",
        "• CHECK constraints (non-negative)",
        "• reserved_quantity <= stock_quantity",
        "• Auto-migrations on API startup",
        "• Persistent volume: pgdata",
    ]
    for i, b in enumerate(pg_bullets):
        draw.text((1216, 286 + i * 24), b, font=load_font(14), fill="#1E40AF")

    # Redis box
    rounded_box(draw, [1190, 480, 1525, 622], radius=14, fill="#FEE2E2", outline="#DC2626", width=3)
    draw_centered_text(draw, (1190, 492, 1525, 532), "Redis 7 + BullMQ", load_font(20, True), "#991B1B")
    redis_bullets = [
        "• Repeatable expiration scheduler",
        "• Queue: reservation-expiration",
        "• Append-only persistence (AOF)",
    ]
    for i, b in enumerate(redis_bullets):
        draw.text((1216, 542 + i * 24), b, font=load_font(14), fill="#7F1D1D")

    # Zone: Background Worker (Bottom)
    rounded_box(draw, [360, 715, 1555, 865], fill="#FAF5FF", outline="#9333EA", width=3)
    draw.text((388, 733), "BACKGROUND WORKER CONTAINER  (src/workers/expirationWorker.js — Decoupled Process)", font=load_font(16, True), fill="#6B21A8")
    steps = [
        (390, 770, 645, 842, "1. BullMQ Job Trigger", "Every 60s + boot sweep"),
        (680, 770, 955, 842, "2. Lock Expired Rows", "FOR UPDATE SKIP LOCKED"),
        (990, 770, 1255, 842, "3. Guard & Release", "min(reserved, expired_qty)"),
        (1290, 770, 1525, 842, "4. Mark RELEASED", "Atomic & 100% Idempotent"),
    ]
    for x1, y1, x2, y2, t, sub in steps:
        rounded_box(draw, [x1, y1, x2, y2], radius=10, fill="#FFFFFF", outline="#C084FC", width=2)
        draw_centered_text(draw, (x1, y1, x2, y2), t, load_font(14, True), "#581C87", -10)
        draw_centered_text(draw, (x1, y1, x2, y2), sub, load_font(12), "#7E22CE", 12)
    arrow(draw, (645, 806), (680, 806), "#9333EA", 2)
    arrow(draw, (955, 806), (990, 806), "#9333EA", 2)
    arrow(draw, (1255, 806), (1290, 806), "#9333EA", 2)

    # Connecting arrows
    arrow(draw, (290, 290), (360, 290), "#0284C7", 3, "HTTP")
    arrow(draw, (720, 295), (720, 330), "#4F46E5", 3)
    arrow(draw, (720, 480), (720, 515), "#059669", 3)
    arrow(draw, (1045, 565), (1190, 330), "#1D4ED8", 3, "SQL / ACID", (-20, -18))
    arrow(draw, (1045, 590), (1190, 550), "#DC2626", 2, "Health Ping", (-10, 18))
    arrow(draw, (1358, 622), (1358, 715), "#DC2626", 3, "Trigger Job", (58, 0))
    # Route Worker -> PostgreSQL around the left edge of Redis (clean, zero text overlap)
    draw.line([(1140, 715), (1140, 385), (1190, 385)], fill="#7E22CE", width=3)
    arrow(draw, (1175, 385), (1190, 385), "#7E22CE", 3, "Release TX", (-36, 155))

    # Footer legend
    draw.text((40, 900), "Docker Compose Orchestration:  api  •  worker  •  db (postgres:15-alpine)  •  redis (redis:7-alpine)  —  Single command: docker compose up --build", font=load_font(14, True), fill="#334155")

    out = ROOT / "architecture.png"
    img.save(out, format="PNG")
    print(f"Saved {out}")


def draw_table(draw, x, y, w, title, fields, header_color="#1E3A8A", border_color="#60A5FA"):
    row_h = 24
    header_h = 34
    h = header_h + len(fields) * row_h + 10
    rounded_box(draw, [x, y, x + w, y + h], radius=10, fill="#FFFFFF", outline=border_color, width=2)
    draw.rounded_rectangle([x, y, x + w, y + header_h], radius=10, fill=header_color)
    draw.rectangle([x, y + header_h - 10, x + w, y + header_h], fill=header_color)
    draw.text((x + 12, y + 7), title, font=load_font(15, True), fill="#FFFFFF")

    fy = y + header_h + 6
    for badge, name, dtype in fields:
        if badge:
            badge_color = "#DC2626" if badge == "PK" else "#2563EB" if badge == "FK" else "#7C3AED"
            draw.rounded_rectangle([x + 10, fy + 2, x + 42, fy + 20], radius=4, fill=badge_color)
            draw.text((x + 15, fy + 3), badge, font=load_font(11, True), fill="#FFFFFF")
        draw.text((x + 50, fy + 2), name, font=load_font(13, True if badge else False), fill="#0F172A")
        bbox = draw.textbbox((0, 0), dtype, font=load_font(12))
        tw = bbox[2] - bbox[0]
        draw.text((x + w - tw - 12, fy + 3), dtype, font=load_font(12), fill="#475569")
        fy += row_h
    return (x, y, x + w, y + h)


def build_schema():
    W, H = 1700, 1080
    img = Image.new("RGB", (W, H), "#F8FAFC")
    draw = ImageDraw.Draw(img)

    # Header
    draw.rectangle([0, 0, W, 90], fill="#0F172A")
    draw.text((48, 20), "Database Entity-Relationship Diagram (PostgreSQL 15)", font=load_font(30, True), fill="#FFFFFF")
    draw.text((48, 57), "All currency columns use NUMERIC(10,2)  •  Strict FK, UNIQUE, partial indexes & CHECK constraints enforce integrity at DB level", font=load_font(16), fill="#94A3B8")

    # Row 1: Catalog & Pricing
    b_cat = draw_table(
        draw, 45, 130, 340, "categories",
        [
            ("PK", "id", "SERIAL"),
            ("", "name", "VARCHAR(120)"),
            ("UQ", "slug", "VARCHAR(140)"),
            ("", "description", "TEXT"),
            ("FK", "parent_id", "INT -> categories.id"),
            ("", "created_at", "TIMESTAMPTZ"),
        ],
        header_color="#0F766E", border_color="#14B8A6",
    )

    b_prod = draw_table(
        draw, 455, 130, 350, "products",
        [
            ("PK", "id", "SERIAL"),
            ("FK", "category_id", "INT -> categories.id"),
            ("", "name", "VARCHAR(200)"),
            ("UQ", "slug", "VARCHAR(220)"),
            ("", "base_price", "NUMERIC(10,2) >= 0"),
            ("", "status", "active|draft|archived"),
        ],
        header_color="#1D4ED8", border_color="#3B82F6",
    )

    b_var = draw_table(
        draw, 875, 130, 350, "variants",
        [
            ("PK", "id", "SERIAL"),
            ("FK", "product_id", "INT -> products.id"),
            ("UQ", "sku", "VARCHAR(64)"),
            ("", "name_modifier", "VARCHAR(120)"),
            ("", "attributes", "JSONB"),
            ("", "price_adjustment", "NUMERIC(10,2)"),
            ("", "is_active", "BOOLEAN"),
        ],
        header_color="#4338CA", border_color="#6366F1",
    )

    b_inv = draw_table(
        draw, 1295, 130, 360, "inventory  [LOCKED FOR UPDATE]",
        [
            ("PK", "variant_id", "INT -> variants.id"),
            ("", "stock_quantity", "INT  CHECK >= 0"),
            ("", "reserved_quantity", "INT  CHECK >= 0"),
            ("", "available (derived)", "stock - reserved"),
            ("", "version", "INT  CHECK >= 1"),
            ("", "updated_at", "TIMESTAMPTZ"),
        ],
        header_color="#B91C1C", border_color="#EF4444",
    )

    # Row 2: Pricing Rules, Carts, Cart Items
    b_rules = draw_table(
        draw, 45, 420, 410, "pricing_rules",
        [
            ("PK", "id", "SERIAL"),
            ("", "name", "VARCHAR(160)"),
            ("", "rule_type", "SEASONAL|CAT|BULK|TIER|PROMO"),
            ("", "discount_type", "PERCENT|FIXED_AMT|FIXED_PRICE"),
            ("", "discount_value", "NUMERIC(10,2) >= 0"),
            ("", "priority", "INT >= 0 (ASC)"),
            ("", "stacking_behavior", "STACKABLE | EXCLUSIVE"),
            ("", "condition_payload", "JSONB"),
            ("", "starts_at / ends_at", "TIMESTAMPTZ"),
            ("", "is_active", "BOOLEAN"),
        ],
        header_color="#9333EA", border_color="#A855F7",
    )

    b_cart = draw_table(
        draw, 515, 450, 300, "carts",
        [
            ("PK", "id", "SERIAL"),
            ("UQ", "user_id", "VARCHAR(100)"),
            ("", "user_tier", "VARCHAR(30)"),
            ("", "created_at", "TIMESTAMPTZ"),
            ("", "updated_at", "TIMESTAMPTZ"),
        ],
        header_color="#0369A1", border_color="#38BDF8",
    )

    b_ci = draw_table(
        draw, 875, 420, 395, "cart_items  [PRICE SNAPSHOT]",
        [
            ("PK", "id", "SERIAL"),
            ("FK", "cart_id", "INT -> carts.id"),
            ("FK", "variant_id", "INT -> variants.id"),
            ("", "quantity", "INT  CHECK > 0"),
            ("", "unit_base_price", "NUMERIC(10,2)"),
            ("", "snapshotted_price", "NUMERIC(10,2)"),
            ("", "applied_discounts", "JSONB"),
            ("", "reservation_status", "ACTIVE|RELEASED|CHECKED_OUT"),
            ("", "reservation_expires_at", "TIMESTAMPTZ (IDX)"),
        ],
        header_color="#C2410C", border_color="#FB923C",
    )

    # Row 3: Orders & Order Items
    b_ord = draw_table(
        draw, 515, 760, 345, "orders",
        [
            ("PK", "id", "SERIAL"),
            ("UQ", "order_number", "VARCHAR(40)"),
            ("", "user_id", "VARCHAR(100)"),
            ("FK", "cart_id", "INT -> carts.id"),
            ("", "total_amount", "NUMERIC(10,2) >= 0"),
            ("", "currency", "CHAR(3) 'USD'"),
            ("", "status", "COMPLETED|CANCELLED"),
        ],
        header_color="#15803D", border_color="#22C55E",
    )

    b_oi = draw_table(
        draw, 920, 760, 370, "order_items",
        [
            ("PK", "id", "SERIAL"),
            ("FK", "order_id", "INT -> orders.id"),
            ("FK", "variant_id", "INT -> variants.id"),
            ("", "sku", "VARCHAR(64)"),
            ("", "product_name", "VARCHAR(200)"),
            ("", "quantity", "INT  CHECK > 0"),
            ("", "unit_price", "NUMERIC(10,2)"),
            ("", "line_total", "NUMERIC(10,2)"),
        ],
        header_color="#166534", border_color="#4ADE80",
    )

    # Integrity Callout Box
    rounded_box(draw, [1335, 440, 1655, 705], radius=12, fill="#FEF2F2", outline="#DC2626", width=2)
    draw.text((1355, 456), "CRITICAL CHECK CONSTRAINTS", font=load_font(14, True), fill="#991B1B")
    checks = [
        "* stock_quantity >= 0",
        "* reserved_quantity >= 0",
        "* reserved_quantity <= stock_quantity",
        "* base_price >= 0",
        "* discount_value >= 0",
        "* percentage <= 100",
        "* parent_id <> id (no self-loop)",
        "* ends_at > starts_at",
        "* quantity > 0",
        "* Partial UQ (cart_id, variant_id)",
    ]
    for i, chk in enumerate(checks):
        draw.text((1355, 488 + i * 21), chk, font=load_font(12, True), fill="#7F1D1D")

    # Relationship Arrows
    # categories self-reference loop
    draw.line([(45, 258), (22, 258), (22, 165), (45, 165)], fill="#0F766E", width=2)
    arrow(draw, (35, 165), (45, 165), "#0F766E", 2)
    # categories -> products
    arrow(draw, (b_cat[2], 220), (b_prod[0], 220), "#1D4ED8", 3, "1 : N")
    # products -> variants
    arrow(draw, (b_prod[2], 220), (b_var[0], 220), "#4338CA", 3, "1 : N")
    # variants -> inventory (1:1)
    arrow(draw, (b_var[2], 220), (b_inv[0], 220), "#B91C1C", 3, "1 : 1")
    # carts -> cart_items
    arrow(draw, (b_cart[2], 525), (b_ci[0], 525), "#0369A1", 3, "1 : N")
    # variants -> cart_items
    arrow(draw, (1050, b_var[3]), (1050, b_ci[1]), "#C2410C", 3, "1 : N", (30, 0))
    # carts -> orders
    arrow(draw, (665, b_cart[3]), (665, b_ord[1]), "#15803D", 3, "1 : N", (30, 0))
    # orders -> order_items
    arrow(draw, (b_ord[2], 855), (b_oi[0], 855), "#15803D", 3, "1 : N")
    # pricing_rules influence arrow routed cleanly in the gap between rows (no box overlap)
    draw.line([(b_rules[2], 440), (485, 440), (485, 382), (975, 382), (975, 420)], fill="#9333EA", width=2)
    arrow(draw, (975, 405), (975, 420), "#9333EA", 2, "Snapshot Rules", (-25, -38))

    # Legend
    rounded_box(draw, [1335, 760, 1655, 920], radius=12, fill="#FFFFFF", outline="#CBD5E1", width=2)
    draw.text((1355, 778), "LEGEND", font=load_font(14, True), fill="#0F172A")
    legend = [
        ("#DC2626", "PK", "Primary Key"),
        ("#2563EB", "FK", "Foreign Key"),
        ("#7C3AED", "UQ", "Unique Constraint / Index"),
    ]
    for i, (color, code, label) in enumerate(legend):
        ly = 810 + i * 32
        draw.rounded_rectangle([1355, ly, 1390, ly + 20], radius=4, fill=color)
        draw.text((1361, ly + 2), code, font=load_font(11, True), fill="#FFFFFF")
        draw.text((1404, ly + 1), label, font=load_font(13), fill="#334155")

    draw.text((45, 1020), "Note: Partial index idx_cart_items_expiring ON cart_items(reservation_expires_at, variant_id) WHERE reservation_status = 'ACTIVE' powers fast worker sweeps.", font=load_font(14), fill="#475569")

    out = ROOT / "schema.png"
    img.save(out, format="PNG")
    print(f"Saved {out}")


if __name__ == "__main__":
    build_architecture()
    build_schema()
