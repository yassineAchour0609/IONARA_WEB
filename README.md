# IONARA Tunisia
A gaming storefront for Tunisia, available in French, English and Arabic (RTL).

## Run locally
Requires Node.js 20.19+. The database is PostgreSQL: by default an embedded PostgreSQL (PGlite) stores its data in `backend/data/`, so nothing else needs to be installed.

From the repository root:
```powershell
npm run setup
# Optional: set DATABASE_URL in backend/.env to use a PostgreSQL server (Supabase, Neon, local server).
npm run dev
```
Open http://localhost:3000. `npm run dev` starts the Express API on port 5000 and the Next.js storefront on port 3000, which forwards `/api` to the API. The Windows launcher `start-shop.bat` runs the same setup and Next.js application.
If the database cannot be reached the API starts in catalog-only mode: browsing and the cart work, while accounts and orders return an unavailable error until the database is reachable.
Setup installs missing frontend/backend dependencies and creates a local JWT secret without printing it.
The schema in `backend/db/schema.sql` is applied automatically at startup (`npm --prefix backend run db:migrate` applies it on its own). Startup fails explicitly when the secret is missing.
For production: `npm run build`, then `npm start`. Use HTTPS and set NODE_ENV=production and CLIENT_URL to the exact public origin. Run the API behind the Next.js same-origin proxy; it binds to loopback.

## Tunisia configuration
- TND is the default currency, formatted to three decimal places (`fr-TN`, `en-GB`, `ar-TN`).
- Official IONARA Tunisia `prices.TND` (in DT) are configured in `shared/catalog.json` matching the product posters, alongside fixed `EUR` and `USD` prices.
- Rebuild/restart both services after catalog changes. The frontend and API consume the same file.
- Google Sign-In: create an OAuth 2.0 Web client in Google Cloud Console, add the site origin (for example http://localhost:3000) to its Authorized JavaScript origins, and set `GOOGLE_CLIENT_ID` in `backend/.env`. Leaving it blank hides the Google button. A Google account whose verified email matches an existing account is linked to it.
- Set `WHATSAPP_NUMBER` (216 plus the 8-digit mobile number) and `CONTACT_EMAIL` in `backend/.env`. Blank values hide contact links.
- Checkout saves an **unpaid order request** awaiting manual confirmation with the customer's preferred Tunisian payment method (`d17`, `edinar`, `sobflous`, `izi`, or `manual`). It does not charge automatically online.
- **Online payment (optional):** set `PAYMENT_PROVIDER=konnect` (bank cards, e-DINAR, Konnect wallet) or `PAYMENT_PROVIDER=flouci` (bank cards, Flouci wallet) plus that provider's keys in `backend/.env` (see `backend/.env.example`). Checkout then offers "Pay online" for TND orders and redirects to the gateway's hosted page. The order is marked paid only after the API re-checks the payment with the gateway (webhook `GET /api/payments/webhook/<provider>` or the return page), and only if the amount matches. Without a provider, nothing changes and all orders stay manual. The webhook URL is built from `PAYMENT_PUBLIC_URL` (or `CLIENT_URL`), so it must be a public HTTPS origin in production.
- Review prices, stock, product editions and fulfillment terms before publishing. Unsupported guarantees, reviews and delivery promises from the original demo are not used in the active shop.

## Features and structure
- `frontend/`: Next.js App Router, React, TypeScript; responsive storefront, catalog filters/sorting, quick view, Steam library search, cart, promo codes, registration/login and order lookup.
- `frontend/src/i18n/messages.json`: complete French/English/Arabic UI and error dictionaries. Locale is saved in a cookie; HTML language/direction and metadata are rendered on the server. Arabic uses RTL.
- `shared/catalog.json`: authoritative products and fixed currency prices; game names remain proper names. Gift cards (Steam, PlayStation, Xbox, Roblox, Google Play) list their amounts as `plans` and their regions as `regions`; the API checks both and prices the order from the chosen amount.
- `backend/`: Express + PostgreSQL. Password hashing, HttpOnly session cookies, owner-only order access, input validation, origin checks and rate limits.
- `legacy/`: archived original static shop and components, excluded from the running application.
- The root `index.html`, `catalog.html`, `product.html`, `js/`, `css/` and `serve.js` are the previous static storefront. They are no longer started by `npm run dev` and are kept only until they are removed.
- `scripts/`: cross-platform setup and startup.

Cart data stores product identifiers and quantities only. The server calculates totals and discounts, disregarding client prices.
Order requests carry an idempotency key, so retries do not create duplicate orders.
Database errors return failures; there are no fabricated users, tokens, orders or successful payment messages.
The destructive public product-seed endpoint has been removed.

## API
- GET /api/health — real database readiness
- GET /api/config — public shop contact details only
- GET /api/products and /api/products/:slug
- POST /api/auth/register, /login, /logout; GET /api/auth/me
- POST /api/auth/google — verifies a Google ID token and opens the same HttpOnly session
- POST /api/orders — authenticated order request
- GET /api/orders/:orderNumber — authenticated owner only
- GET /api/payments/config — whether online payment is enabled and which provider
- POST /api/orders/:orderNumber/pay — owner starts an online payment, returns `payUrl`
- POST /api/orders/:orderNumber/pay/verify — owner re-checks payment status after returning from the gateway
- GET /api/payments/webhook/:provider — gateway notification; status is always re-verified with the gateway API

Frontend calls use /api with a server-side proxy. Set API_URL in frontend/.env.local if the API runs elsewhere.
Promo codes: IONARA10 and GAMER10 (10%), VIP20 (20%), validated again by the API.

## Verification
```powershell
npm test
npm run test:i18n
npm run build
npm install
npx playwright install chromium
npm run test:browser
```
API tests use a separate temporary in-memory PostgreSQL (PGlite); they never connect to the shop database.
Browser tests use Playwright Chromium. They start isolated test servers and a temporary database, and exercise language switching, RTL, catalog/cart, auth failures and persisted orders.
No production database migration is performed. Existing orders/users are not deleted; old guest orders lack verified ownership and are not exposed to new accounts.
