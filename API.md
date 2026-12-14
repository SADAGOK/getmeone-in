# GetMeOne HTTP reference

Base path `/api`. Responses are JSON unless noted. Use the same host and scheme as SITE_URL. Send a session cookie with credentials. Writes require POST with an exact Origin, X-Store header set to 1 and application/json, except the multipart upload and signed webhook. Success is 200. Validation usually returns 400 with an error field. Forbidden requests return 403 and rate limits return 429. The browser limit is 120 requests per minute per IP. Auth allows 20 attempts per 15 minutes. Native applications would need an additional token-based authentication layer.

## Public and customer routes

| Method and suffix | Input and result |
|---|---|
| GET /products | search, category, min, max, sale=1, sort=popular/latest/low/high, page starting at 1, optional comma-separated ids. Returns count and products, 24 per page or up to 500 explicit IDs |
| POST /auth | action register with email, password (10–128 characters), name, optional phone. Login uses action login, email accepts email or registered phone, plus password. Sets HTTP-only sid. Other actions are logout, forgot with email, reset with code and password, sendOtp with phone in email, verifyOtp with phone in email and otp. Include captcha when configured |
| GET /me | Empty object for guests. Returns user and orders. Admin receives customers, leads, coupons and reports. Add ?brief=1 for profile only |
| POST /profile | name, addresses as strings, wishlist as SKU strings. Replaces all three fields |
| POST /subscribe | email. Persists a lead |
| POST /review | sku, stars from 1 to 5, body. One per delivered product and user |
| POST /quote | cart and optional code. Returns subtotal, discount, shipping and total in whole INR |
| POST /order | Quote input plus address, method cod or online, total and a new UUID requestId. Returns id, amounts and online gateway order remote and public key. Duplicate request IDs roll back |
| POST /verify | id, razorpay_payment_id, razorpay_signature. Server checks capture amount and currency |
| POST /razorpay/webhook | Raw JSON and X-Razorpay-Signature. Accepts payment.captured. Returns 204 for processed and ignored events |

Example checkout payload, with a sample SKU and amount to replace using the catalogue and quote

```json
{
  "cart":[{"sku":"GEXAMPLE01","variant":"","qty":1}],
  "code":"",
  "method":"cod",
  "total":2400,
  "requestId":"d6077d12-671a-4087-bb35-104191242aed",
  "address":{"name":"Demo Customer","phone":"9876543210","email":"buyer@example.test","address":"Example Street","city":"Mumbai","state":"Maharashtra","pin":"400001"}
}
```

## Management

Authenticated admin and vendor requests use POST under /api/manage.

| Suffix | JSON or multipart |
|---|---|
| /upload | Multipart file, 8 MB maximum, decoded and converted to WebP. Returns url |
| /category | name and image. Admin may pass old to rename or old and remove=true to delete an empty category |
| /categories | Array of name and image objects, add only |
| /products | Array of up to 500 rows. Use products.csv fields with arrays for images and variants. Omit sku to create. Supply sku for partial updates and sku plus remove=true for deletion. Vendor writes are scoped to owned products |
| /settings | Admin only. Pass kind, id, value. Coupon and post accept null for deletion |

Settings kinds

- coupon uses an uppercase code as id, percent and optional ISO until.
- post uses a URL slug as id, title, body, author, category, tags, seo and related SKU list.
- config uses store as id and banner, whatsapp digits, cod boolean, online boolean and shipping amount.
- role uses a user UUID and customer or vendor.
- order uses purchase UUID, status and tracking. Status accepts Confirmed, Packed, Shipped, Delivered and Cancelled. Shipment updates are manual.

## Entity relationships

```mermaid
erDiagram
  USERS ||--o{ TOKENS : authenticates
  USERS o|--o{ PURCHASES : places
  USERS o|--o{ PRODUCTS : manages
  CATEGORIES ||--o{ PRODUCTS : groups
  PURCHASES ||--|{ ITEMS : contains
  PRODUCTS o|--o{ ITEMS : snapshots
  USERS ||--o{ REVIEWS : writes
  PRODUCTS o|--o{ REVIEWS : receives
  CONTENT { string kind PK
    string id PK
    text body }
  LEADS { string email PK
    bigint created }
```

The SQL DDL is in schema.sql. Order lines retain the name, SKU, quantity, variant and unit price after a product is removed. Product details, profile addresses, wishlists and content bodies use JSON text. Product ownership and historical SKU associations are logical references. Timestamps use Unix milliseconds. Stock belongs to a product and is shared by its options.

