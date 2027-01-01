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
- **Dinars only, no crypto (for now).** The shop shows and accepts TND only, and crypto payments (USDT TRC20 and "Crypto") are hidden and refused. To bring them back, set `SHOP_CURRENCIES=TND,EUR,USD` and/or `CRYPTO_PAYMENTS_ENABLED=true` in `backend/.env` and restart. EUR/USD prices and the wallet address already saved are kept, and USDT orders placed earlier can still be paid and checked.
- **Payment receipt:** at checkout, or later from the order page or the order tracking, the customer attaches a JPG, PNG, WebP or PDF receipt (4 MB maximum). It is stored in the database (`order_receipts`), shown on the order in /admin, and readable only by the order's owner and the admins. It can be replaced until the order is paid or cancelled.
- **Sending the request:** after checkout, a manually paid order shows "Last step: send your request" until the customer clicks WhatsApp or Instagram; only then does it say "Request saved". The order and its receipt are stored before that click, and /admin marks such orders "not sent" with their own filter. The shop records the click, not whether the message was really sent.
- **The catalog is dynamic.** Products live in the PostgreSQL `products` table and are managed from the admin panel at `/admin`: create, edit, hide, delete, prices (TND/EUR/USD), amounts/plans, regions, images (uploaded images are stored in the database). Changes show on the site immediately, without rebuilding. The shop starts with an empty catalog (`shared/catalog.json` is empty); the former demo products and sample reviews are removed once from existing databases. Ratings, review counts and sales shown on the site come only from real reviews and confirmed orders.
- **Admin access:** set `ADMIN_EMAILS=you@example.com` (comma separated) in `backend/.env`, restart, then sign in with that email (password or Google). Or run `npm run make-admin -- you@example.com` for an existing account. Admins can promote other customers from the Clients tab.
- **Import a product from a document:** in the Produits tab, "Importer un document" reads a Word (.docx), PDF, Excel (.xlsx/.ods), OpenDocument text, CSV, text, RTF, HTML or JSON file. It finds the title (`Titre :` line or the heading before the list), the price (`Prix : 30 DT / 9 €`), the platform and a description, keeps the game list, picks the best-known games as highlights and writes a sales description. The draft opens in the product form to be checked before saving. Without an image, the cover is drawn automatically (`/api/products/<slug>/cover.svg`). The product page then shows the number of games, the top games and a searchable A–Z list.
- **Instagram products:** `npm run add-instagram-products` (shop stopped) adds the products published on the Instagram page, listed in `shared/instagram-products.json` (games, Steam offline account, V-Bucks, Fortnite Crew, Robux, Valorant VP, Steam and PSN cards, prices in TND). Products that already exist are kept as edited in /admin; add `-- --update` to overwrite them (`-- --update --only=carte-psn,robux-roblox` for some of them only).
- **Game descriptions:** the product page of a single game shows its genres, story and key features in the three languages, written from the publisher's official page. Texts are in `frontend/src/lib/game-descriptions.json`; a product gets one when its title is the name of the game (`names`), ignoring words such as PC, PS5 or Compte. Nothing is stored in the database.
- **Sales and flash sales:** in the product form, "Promotion" takes a percentage and an optional end date. The normal price stays in the product: the shop shows it crossed out next to the reduced price (rounded to 100 millimes), with a countdown when there is an end date, and it comes back by itself at the end. It applies to every amount of a gift card. If a price changes while a customer is paying, they see the new total before the order is saved.
- **Promo codes:** the "Codes promo" tab creates, pauses and deletes codes, each with a percentage (1 to 90), an optional end date and an optional total number of uses. A use is an order placed with the code; cancelling the order gives it back. A code also applies to products on sale. The codes formerly written in the source (IONARA10, GAMER10, VIP20, PARRAIN5, COINS10) are added once, active and unlimited. The bundle discounts (BUNDLE3, BUNDLE5) and referral codes stay automatic.
- **Accounts in stock:** in the "Comptes en stock" tab, paste the game accounts or codes you sell (one per line: `login | password | note`, `login:password`, or a code alone). When an order is marked *Livrée*, one available account per purchased unit is assigned automatically and the customer sees it in their order. Products without accounts in stock keep the manual delivery flow.
- **Codes per amount and region (Free Fire, gift cards):** for a product sold in several amounts or regions, pick the amount first, then paste its codes. The customer only ever receives a code for the amount and region bought; codes added before this was recorded show "Montant à préciser" and are not delivered until it is set. Tick "Livrer avec un code du stock" on the product so its orders stay locked until a matching code is in stock, even in the top-up category. The Free Fire guide links to `shop.garena.sg`; when your supplier's codes use another address, write it in the note of the codes.
- **Account warranty:** customers see the days left on each delivered account, counted from its delivery. The default is 30 days (admin, Réglages tab, or `WARRANTY_DAYS`), and a product can have its own length (0 = none). Gift cards, top-ups and passes have none unless set on the product. The length is fixed at delivery; accounts delivered before this feature follow the current one.
- **Activation guides:** `/guides` explains how to use Steam, PlayStation, Roblox and Free Fire accounts and codes in three languages. The matching guide also appears on delivered orders and is linked from the product page. Texts are in `frontend/src/lib/guides.ts`.
- Google Sign-In: create an OAuth 2.0 Web client in Google Cloud Console, add the site origin (for example http://localhost:3000) to its Authorized JavaScript origins, and paste the client ID in the admin panel (Réglages tab), or set `GOOGLE_CLIENT_ID` in `backend/.env`. Leaving both blank hides the Google button. A Google account whose verified email matches an existing account is linked to it.
- **Sign-in window:** Google and Discord buttons on top, then e-mail/password. Each option appears only once it is configured in the admin panel (Réglages tab) or in `backend/.env`:
  - Discord: create an application at discord.com/developers, add `<CLIENT_URL>/api/auth/discord/callback` under OAuth2 > Redirects, then paste the client ID and secret. Only verified Discord e-mails are accepted; a matching e-mail links to the existing account.
  - Cloudflare Turnstile (anti-bot): paste the site key and secret key. Login, registration and "forgot password" then require the check. Off while either key is blank.
  - Forgot password: set an SMTP server and sender address. Customers receive a single-use link valid for 1 hour (`/?reset=…`). Without SMTP the window shows WhatsApp/e-mail contact instead. Use "Send a test email" to check the settings.
- **Review request:** once SMTP is configured, the customer gets one e-mail per delivered order (1 day later by default) with a link to each product they have not reviewed. Delay and off switch: Réglages > E-mails, or `REVIEW_REQUEST_DAYS`. Orders delivered before this feature, or more than 14 days overdue, are not written to. Links use `CLIENT_URL`, so set it to the public address.
- Set `WHATSAPP_NUMBER` (216 plus the 8-digit mobile number) and `CONTACT_EMAIL` in `backend/.env`. Blank values hide contact links.
- Checkout saves an **unpaid order request** awaiting manual confirmation with the customer's preferred Tunisian payment method (`d17`, `edinar`, `sobflous`, `izi`, or `manual`). It does not charge automatically online.
- **Online payment (optional):** set `PAYMENT_PROVIDER=konnect` (bank cards, e-DINAR, Konnect wallet) or `PAYMENT_PROVIDER=flouci` (bank cards, Flouci wallet) plus that provider's keys in `backend/.env` (see `backend/.env.example`). Checkout then offers "Pay online" for TND orders and redirects to the gateway's hosted page. The order is marked paid only after the API re-checks the payment with the gateway (webhook `GET /api/payments/webhook/<provider>` or the return page), and only if the amount matches. Without a provider, nothing changes and all orders stay manual. The webhook URL is built from `PAYMENT_PUBLIC_URL` (or `CLIENT_URL`), so it must be a public HTTPS origin in production.
- Review prices, stock, product editions and fulfillment terms before publishing. Unsupported guarantees, reviews and delivery promises from the original demo are not used in the active shop.

- **Gift card regions:** each product's regions are chosen in /admin (Produits > Régions, one click per country) and the customer picks one on the product page. The first start after this update adds regions once to the `carte-steam` and `carte-psn` products that have none. An amount can be tied to one region (its own price); otherwise it is sold in every region. A region without amounts shows "on request" and cannot be ordered. Stock codes record the region they are for (see below); a region that never had codes in stock is still delivered by hand.

## Features and structure
- `frontend/`: Next.js App Router, React, TypeScript; responsive storefront, catalog filters/sorting, quick view, Steam library search, cart, promo codes, registration/login and order lookup.
- `frontend/src/i18n/messages.json`: complete French/English/Arabic UI and error dictionaries. Locale is saved in a cookie; HTML language/direction and metadata are rendered on the server. Arabic uses RTL.
- `shared/catalog.json`: starter catalog copied into the database on first start; game names remain proper names. Gift cards (Steam, PlayStation, Xbox, Roblox, Google Play) list their amounts as `plans` and their regions as `regions`; the API checks both and prices the order from the chosen amount.
- `backend/`: Express + PostgreSQL. Password hashing, HttpOnly session cookies, owner-only order access, input validation, origin checks and rate limits.
- `legacy/`: archived original static shop and components, excluded from the running application.
- The root `index.html`, `catalog.html`, `product.html`, `js/`, `css/` and `serve.js` are the previous static storefront. They are no longer started by `npm run dev` and are kept only until they are removed.
- `scripts/`: cross-platform setup and startup.

Cart data stores product identifiers and quantities only. The server calculates totals and discounts, disregarding client prices; the total the customer saw is only compared, and a difference is refused (`PRICE_CHANGED`).
Order requests carry an idempotency key, so retries do not create duplicate orders.
Database errors return failures; there are no fabricated users, tokens, orders or successful payment messages.
The destructive public product-seed endpoint has been removed.

## API
- GET /api/health — real database readiness
- GET /api/config — public shop contact details only
- GET /api/products and /api/products/:slug — visible products from the database (game lists are summarised as `libraryCount`)
- GET /api/products/:slug/library — full game list of a product; GET /api/products/:slug/cover.svg — generated cover
- POST /api/admin/products/import — reads a document and returns a product draft (nothing is saved)
- POST /api/promo-codes/check — discount given by a promo code
- /api/admin/* (admin only): products CRUD, promo codes, image upload, accounts in stock, customers and roles, settings
- GET /api/images/:id — product images uploaded from the admin panel
- POST /api/auth/register, /login, /logout; GET /api/auth/me
- PATCH /api/auth/profile — changes the signed-in customer's name; POST /api/auth/password — changes the password (current one required) and signs out the other devices
- POST /api/auth/google — verifies a Google ID token and opens the same HttpOnly session
- GET /api/auth/discord and /api/auth/discord/callback — Discord OAuth2 sign-in
- POST /api/auth/forgot and /api/auth/reset — password reset by e-mail link
- POST /api/orders — authenticated order request
- GET /api/orders/:orderNumber — authenticated owner only
- PUT /api/orders/:orderNumber/receipt — attaches the payment receipt; GET returns the file (owner and admins); POST /api/orders/track/receipt — same from the phone-based tracking
- GET /api/payments/config — whether online payment is enabled and which provider, the offered currencies and whether crypto is on
- POST /api/orders/:orderNumber/pay — owner starts an online payment, returns `payUrl`
- POST /api/orders/:orderNumber/pay/verify — owner re-checks payment status after returning from the gateway
- GET /api/payments/webhook/:provider — gateway notification; status is always re-verified with the gateway API

Frontend calls use /api with a server-side proxy. Set API_URL in frontend/.env.local if the API runs elsewhere.
Promo codes are managed in /admin (Codes promo tab) and validated again by the API when the order is placed.

## Security

- **Encryption at rest**: stock account logins, passwords, linked e-mails and their passwords, and secret settings (API keys, SMTP password) are stored encrypted with AES-256-GCM. The key is `DATA_ENCRYPTION_KEY` in `backend/.env`, created at first start. **Back up `backend/.env` together with `backend/data`**: without the key the encrypted data cannot be read. Values saved before this version are encrypted automatically at startup.
- **Admin access**: `ADMIN_EMAILS` only promotes an address that has been proved (Google or Discord sign-in, or a password reset link). Existing admins keep their role. `npm run make-admin -- email` still works.
- **Sessions**: a password reset, the removal of the admin role or "Sign out all my devices" (admin, Security tab) ends every open session of the account.
- **Admin audit log**: every revealed password and every change to stock, roles, settings, products and orders is recorded (admin, Security tab). Passwords are never sent in the stock list: each one is revealed on demand.
- **USDT payments**: a pasted transaction ID pays an order only if the transfer is exactly that order's unique amount and was sent at most 2 minutes before the order; a rejected ID is not kept, so nobody can claim or block another customer's payment.
- **Promotions and reviews**: referral codes must belong to another existing account; the referrer is rewarded at the new customer's first paid order. One review per account and product, rate limited; the "verified purchase" badge needs a paid order.
- **Content Security Policy**: every page gets a fresh nonce (`frontend/src/proxy.ts`); inline scripts without it are refused.
- **Requests**: per-visitor and per-account rate limits on sign-in, cross-site writes refused (Origin, Sec-Fetch-Site, JSON only), strict security headers (CSP, anti-framing, HSTS in production). `TRUST_PROXY` adjusts which proxies are trusted for the visitor address (default: loopback).

## Verification
```powershell
npm test
npm run test:i18n
npm run build
npm install
npx playwright install chromium
npm run test:browser
```
API tests use a separate temporary in-memory PostgreSQL (PGlite) seeded with the demo catalog in `backend/tests/fixtures/`; they never connect to the shop database.
Browser tests use Playwright Chromium. They start isolated test servers and a temporary database, and exercise language switching, RTL, catalog/cart, auth failures and persisted orders.
No production database migration is performed. Existing orders/users are not deleted; old guest orders lack verified ownership and are not exposed to new accounts.
