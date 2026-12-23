# API Reference

Interactive Swagger UI is served at **`http://localhost:8080/api-docs`** and the raw OpenAPI 3.0 specification is at **`http://localhost:8080/openapi.yaml`**.

## Endpoints Summary

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Health check for API, PostgreSQL, and Redis |
| `GET` | `/categories?format=nested\|flat` | List hierarchical categories |
| `POST` | `/categories` | Create a category (supports `parent_id`) |
| `GET/PUT/PATCH/DELETE` | `/categories/:id` | Read, update, or delete category |
| `GET` | `/products?page=1&limit=20&status=&category_id=&search=` | Paginated product listing |
| `POST` | `/products` | Create product (`201 Created`) |
| `GET/PUT/PATCH/DELETE` | `/products/:id` | Read, update, or delete product |
| `GET` | `/products/:id/price?variant_id=&quantity=&user_tier=&promo_code=` | Dynamic price calculation + discount breakdown |
| `GET` | `/products/:productId/variants` | List variants and stock for a product |
| `POST` | `/products/:productId/variants` | Add variant and initialize inventory (`reserved_quantity = 0`) |
| `GET/PUT/PATCH/DELETE` | `/variants/:id` | Read, update, or delete variant |
| `GET` | `/variants/:id/price?quantity=&user_tier=&promo_code=` | Dynamic price calculation by variant ID |
| `GET/PUT/PATCH` | `/inventory/:variantId` | Read or safely update physical stock |
| `GET/POST/PUT/PATCH/DELETE` | `/pricing-rules` / `/pricing-rules/:id` | Manage dynamic pricing rules |
| `GET` | `/cart` | Retrieve active cart with snapshotted prices (`X-User-Id` header or `user_id` query) |
| `POST` | `/cart/items` | Atomically reserve inventory & snapshot price (`409` if insufficient stock) |
| `PUT/PATCH` | `/cart/items/:id` | Update item quantity & adjust reservation atomically |
| `DELETE` | `/cart/items/:id` | Remove item & release reserved stock |
| `POST` | `/cart/checkout` | Atomically finalize order, deduct stock & clear reserved quantity |
| `GET` | `/cart/orders` | List completed orders for a user |

## Sample Requests

### Dynamic Pricing Calculation
```bash
curl "http://localhost:8080/products/1/price?variant_id=2&quantity=5&user_tier=gold&promo_code=SAVE10"
```

### Add Item to Cart (with Price Snapshot & Inventory Reservation)
```bash
curl -X POST http://localhost:8080/cart/items \
  -H "Content-Type: application/json" \
  -H "X-User-Id: shopper-1" \
  -d '{"variant_id": 1, "quantity": 2, "user_tier": "gold", "promo_code": "SAVE10"}'
```

### Update Cart Item Quantity
```bash
curl -X PUT http://localhost:8080/cart/items/1 \
  -H "Content-Type: application/json" \
  -H "X-User-Id: shopper-1" \
  -d '{"quantity": 3}'
```

### Checkout
```bash
curl -X POST http://localhost:8080/cart/checkout \
  -H "Content-Type: application/json" \
  -H "X-User-Id: shopper-1" \
  -d '{}'
```
