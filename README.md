# GetMeOne.in

Next.js 16.5.1 Pages Router, React, Tailwind CSS, Lato, Express, MySQL and a local SQLite preview. Run commands in the folder containing package.json. The production server is server.mjs.

## Local preview

Install Node 24 and copy config.sample to .env. Keep DEMO=1 and DATABASE_URL empty for preview. Set ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 10 characters before first startup to create a dashboard account. Never use real buyer data here.

```powershell
Copy-Item config.sample .env
npm.cmd ci
npm.cmd run build
npm.cmd start
```

Open http://localhost:3210 using that exact hostname. Use /admin for the dashboard, /account for registration, /shop for browsing. The SQLite file wellness-preview.sqlite persists between launches. Use HELLO10 and cash on delivery to simulate checkout. Online payments are disabled in demo mode. Use npm run dev during development.

Run npm test after building. The tests use an in-memory database and port 3268. The separate command node smoke.mjs uses Playwright with Edge on Windows, a disposable admin account, in-memory data and port 3267. Set BROWSER_PATH for a different Chromium binary. Run tests from a clean checkout without production service environment variables.

## Project map

| Location | Responsibility |
|---|---|
| pages/_app.jsx and pages/[[...path]].jsx | Storefront, account routing, server rendering and metadata |
| panel.jsx, metrics.jsx, style.css | Checkout, account, admin, consent and responsive styling |
| server.mjs | Express API, role checks, SEO endpoints and Next server |
| db.mjs, schema.sql | Database drivers, transaction helpers, DDL and demo seed |
| payments.mjs, webhook.mjs | Capture, expiry, reconciliation and signed notifications |
| public and uploads | Bundled artwork and persistent uploaded images |
| API.md | Endpoint reference and Mermaid ER diagram |
| HOSTINGER.md, SEO.md | Deployment and search launch checklists |
| MARKETING.md | Separate launch and product copy for approval |
| categories.csv, products.csv, updates.csv | Initial categories, product examples and partial bulk updates |

## Catalogue operations

1. In Admin → Categories, add a name and image path or import categories.csv. Categories have no fixed count. Upload an image first and paste the returned /uploads path or use a trusted HTTPS asset URL.
2. In Products, enter the exact category, brand, name, selling price, MRP, stock and at least one image. Use whole rupees. The SKU is generated upon creation. Use | between gallery images or option names. Options share price and stock. Use separate products for independent inventory. Supply direct HTTPS MP4 and PDF URLs. Use ISO timestamps with timezone for flash-sale end. After expiry, MRP applies.
3. Import products.csv after creating the sample categories. The two iCare records have zero stock. Review product labels, sizes, pricing, taxes and sale eligibility before enabling. Replace the example SKU in updates.csv with an existing SKU. Imports are transactional in batches of up to 500. Omitting a SKU creates a new product.
4. Register sellers as customers, then grant vendor access in Customers. Vendors can add categories, upload photos and edit their own catalogue. Administrators manage roles and store-wide operations. Verify seller identity and review listings separately.
5. Promotions accepts a code, percentage and optional expiry. Settings controls the announcement, shipping, WhatsApp and payment methods. Blog keys should be lowercase hyphenated slugs. Separate related SKUs with commas. Reviews are limited to completed purchases.
6. Orders contains shipment status, manual tracking and a printable invoice summary. Revenue includes paid online and delivered COD orders and excludes cancellations. The detailed order view and monthly breakdown cover the latest 500 orders. The overview totals aggregate all orders.

## Design and data

The supplied design folder held About Face, Don't Make Me Think Revisited and a frontend design brief. The interface applies task-oriented navigation, visible cart feedback, concise labels and progressive checkout. These references are excluded from the distribution. The header uses the supplied Crescenzia SVG. The footer reproduces the rendered ring pessary page, including its original product and policy URLs. The hero, cup, pad and category images are illustrative. Preview cup and pad prices are samples. Confirm that campaigns represent stocked products before launch. The existing workspace supplied photos for two iCare product lines and a reference price of ₹2,400 for the dilator set. No complete priced catalogue or approved testimonials were available.

## Scope and release status

This is a staging build. The production build, SQLite API tests and Edge smoke flows ran locally. MySQL, Docker, external integrations and live hosting have not been verified. The store supports India, English and INR. Additional currencies, translations, vendor settlement, dedicated mobile authentication, automated courier events, tax invoice fields and automated refunds require further work. The integration uses Razorpay. Easebuzz is not implemented. Newsletter subscriptions persist in the dashboard and need an outbound campaign service. Do not publish until the checks in HOSTINGER.md pass.

