# Samverse — project guide

This document explains how the whole project is built: the shape of the system,
what every folder is for, how the storefront and the admin console work now, and
why the code is arranged the way it is. Read this once and you can answer
questions about any file in the repository.

For review answers in spoken form, use `STUDY-NOTES.md`. This file is the map;
that one is the script.

Status: docs updated 31 Dec 2026; Round 6 audit fixes verified locally -
backend 352/352 tests in 32 files, frontend lint + 362/362 tests in 62 files +
build (unchanged), Playwright e2e 15/15 tests in 6 specs. CI was last green on
the Round 5 merge (see `PENDING.md`). Nothing is deployed; CD is only a proposal
in `docs/CD-PROPOSAL.md`.

---

## 1. What the project is

Samverse is a Samsung-style e-commerce storefront built on the MERN stack
(React SPA + Express JSON API + MongoDB). It started as the Brototype **Module
16** exam project — identity and account management — and has since grown a
practice build on top of that foundation into a working shop.

Three surfaces share one codebase:

- **Storefront** — a curated home page, a seeded 51-product Samsung catalogue
  with search, facets, sorting and product variants, product detail with specs,
  offers, reviews and related products, wishlist, a server-side cart that
  survives sign-in (guest cart merged on login), coupons, cash-on-delivery
  checkout with transactional stock reservation, order history with cancel /
  returns / PDF invoice, and a support FAQ.
- **Accounts** - signup with a real emailed OTP, password login (with a working
  "Remember me"), Google SSO, forgot/reset password, profile with photo, name, phone and
  email change (proved with a code), saved delivery addresses with optional
  India Post PIN lookup, short-lived access tokens, rotating refresh cookies,
  and role-based access.
- **Admin console** — a separate shell at `/admin` for staff: users (search,
  pagination, detail, edit name/phone, block/unblock, delete), categories,
  products (list, editor, variants, status, soft delete/restore), inventory,
  reviews moderation, coupons, orders (search, filters, status progression,
  return review), and home-page curation.

What makes the app run:

- `frontend/` — React 19 + Vite + Tailwind 4, React Router 7, axios.
- `backend/` — Express 4, Mongoose 9, JWT, bcryptjs, nodemailer, multer,
  pdfkit, express-rate-limit, helmet, @aws-sdk/client-s3 for Cloudflare R2.
- `e2e/` - Playwright 1.66 (Chromium only), 15 tests in six specs.
- MongoDB Atlas M0 in Mumbai (`ap-south-1`, replica set) for development.
  Tests and e2e use a local single-node replica set instead and never touch
  Atlas.
- Images (product, avatar, review) go through `utils/imageStore.js`, which
  picks the driver via `STORAGE_DRIVER` (`r2` or `local`; empty defaults to
  `r2` in production and `local` in dev/test). R2 needs all five `R2_*` keys
  or boot fails; `STORAGE_DRIVER=local` is an explicit production opt-in that
  logs a warning. Local files live in `backend/uploads/` and are served at
  `/uploads`; production never silently falls back to local disk.

---

## 2. The shape of the system

Two separate applications in one repository.

```
Browser
  │
  ├── http://localhost:5173 ── React SPA (Vite)  ── frontend/
  │        │
  │        └── axios, JSON, Bearer access token ──► Express :5000 (or /api via the Vite proxy)
  │            + httpOnly refresh cookie                   Express API ── backend/
  │                                                              │
  │                                                              ├── Mongoose ──► MongoDB
  │                                                              └── imageStore ──► Cloudflare R2 or local disk
  └── Google OAuth redirect back to the API ──► SPA with ?code=… (exchanged, never a token)
```

- The frontend is a single-page app. It never renders HTML on the server; it
  fetches JSON and draws the result. Routes are lazily loaded, with an error
  boundary keyed by path so a crash does not outlive the page that caused it.
- The backend is a JSON API only. It has no views and no templating engine.
- The browser only talks to its own origin: the Vite proxy forwards `/api` to
  Express, so the SPA and API share an origin for cookies. Direct calls to
  `:5000` work in development because CORS allows `FRONTEND_URL` and (outside
  production) `http://localhost:5173` with credentials.
- MongoDB is the database for all state, including carts and guest carts.

### Dev database and local test databases

Dev runs on Atlas M0 (`MONGO_URI` in `backend/.env`); the old local
`mongodb://127.0.0.1:27017/samverse` line stays commented as a rollback. Atlas
rejects TLS from an IP that is not on its Network Access list, so after joining
a new network run:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\atlas-allow-ip.ps1
```

`npm run dev` in `backend/` runs the same script as a `predev` step, and a
failure there is ignored so the API still starts. The script reads
`MONGODB_ATLAS_PUBLIC_API_KEY`, `MONGODB_ATLAS_PRIVATE_API_KEY` and
`MONGODB_ATLAS_PROJECT_ID` from the user environment (set 11 Dec 2026, never
committed) and adds the current public IP.

Tests do not use Atlas. `backend/tests/test.env` points them at a local MongoDB
single-node replica set (`rs0`, database `samverse_test`), so the suite runs
offline and leaves Atlas alone. That local server was converted from standalone
on 15 Dec 2026 by adding `replication.replSetName: rs0` to `mongod.cfg`,
restarting the service and running `rs.initiate()` once. One-time setup on a new
machine: start the MongoDB service, then run `rs.initiate()` once in `mongosh`
(transactions need a replica set).

Browser e2e follows the same rule: Playwright starts an API on `:5100` with a
disposable `samverse_e2e` database on that local replica set (the seed refuses
any name that does not end in `_e2e`) and previews the built SPA on `:4173`
behind the `/api` proxy, so the run never points at Atlas and never reuses a
dev server.

Why two apps instead of server-rendered pages: the exam asks for a separate
admin surface and a mobile-reachable link. A JSON API can be consumed by both
surfaces and by a phone through a forwarded port without rewriting anything.

---

## 3. Folder map

### 3.1 Backend — `backend/`

```
backend/
├── src/
│   ├── server.js          reads .env, connects Mongo, starts listening, graceful shutdown
│   ├── app.js             builds the Express app, mounts routes, /health, /uploads, CORS, limiter
│   ├── config/db.js       Mongoose connection
│   ├── routes/            URL → middleware chain → controller, nothing else
│   │                      authRoutes, userRoutes, adminRoutes, catalogRoutes, guestCartRoutes
│   ├── controllers/       read req, call a service, write res
│   ├── services/          all business rules; throws Error with .status
│   │                      auth, otp, token, oauth, user, admin, pin,
│   │                      catalog, product, variant, category, cart, coupon, order, review, home
│   ├── models/            Mongoose schemas only (14 collections)
│   ├── middlewares/       auth, adminOnly, validate, upload (multer), rateLimit, errors
│   ├── validators/        pure functions returning { field: message }
│   │                      auth, user, category, product, coupon, review
│   └── utils/             mailer, token, authCookies, pricing, imageStore, phone,
│                          invoice (pdfkit), seed and migrate scripts
├── seed-assets/products/  manifest.json + ATTRIBUTION.md + seeded Samsung photos
├── uploads/               local image fallback when R2 keys are missing (gitignored)
├── tests/                 Node test-runner suites, test.env and e2e.env
└── .env / .env.example    secrets (gitignored) and the key list
```

Each folder has exactly one job:

| Layer | May do | May not do |
|---|---|---|
| Route | pick the middleware chain for a URL | contain logic |
| Validator | return an object of field errors | touch the database |
| Controller | read `req`, call one service, send `res` | contain business rules |
| Service | all rules, database access, throw `Error` with `.status` | know about `req` / `res` |
| Model | describe the data and its indexes | contain rules |

The payoff is visible in one place: `authService.login` is called by **both**
`authController.login` (shoppers) and `adminController.login` (staff). The rule
"blocked accounts cannot sign in" exists once, not twice. The same split is
kept through the newer services: `catalogService` composes products, variants
and facets; `couponService.quote` is reused by the cart, checkout and
`applicable` endpoints; `orderService` owns the status ladder, cancel and
return transactions.

`app.js` mounts five route groups: `/user/auth`, `/user` (protected by
`protect`), `/admin` (per-route `protect` + `adminOnly`), `/products` (public
catalogue) and `/cart` (public guest cart keyed by header). `generalLimiter`
spans `/user` and `/cart`; `authLimiter` guards credential and OTP endpoints,
`/refresh` has its own token-keyed limiter with an IP ceiling, admin login is
keyed per IP and account behind a 30/15 min per-IP cap, and PIN lookup is
keyed per user. `TRUST_PROXY` is a
whole hop count (`1` behind one tunnel/nginx, `0` when direct); it defaults off
and invalid values fail boot. Express listens on `127.0.0.1` only.

### 3.2 Frontend — `frontend/`

```
frontend/src/
├── main.jsx               React root
├── App.jsx                two routers: /admin/* and everything else; lazy routes, error boundary
├── index.css              Tailwind entry + brand tokens
├── api/
│   ├── axios.js           base URL, attaches memory access token, single-flight refresh, 15s timeout
│   ├── auth.js            memory access token, non-secret `user` marker in localStorage, useAuth() hook
│   ├── admin.js           separate axios instance with memory-only admin token + `adminUser` marker
│   └── cart.js            cart, wishlist, coupons, checkout, orders, invoice, guest merge
├── context/
│   └── ShopContext.jsx    shared cart + wishlist state and counts for header and cards
├── components/
│   ├── Header.jsx         storefront header, search, categories, nav, user menu
│   ├── Footer.jsx         dark four-column footer, categories read from API
│   ├── Logo.jsx, LogoLoader.jsx, PageLoader.jsx, RouteLoader.jsx
│   ├── Avatar.jsx, AuthLayout.jsx, OtpInput.jsx, OtpSuccess.jsx, SsoButtons.jsx
│   ├── ProductCard.jsx    price, stock, sale badge, add-to-cart or Choose options, wishlist heart
│   ├── Reviews.jsx        review list, rating distribution, submit form, helpful toggle
│   ├── SortDropdown.jsx, ToastHost.jsx, ErrorBoundary.jsx, ScrollRestoration.jsx
│   ├── profile/           AddressForm, AddressModal, ChangeEmail, ChangePassword, SettingsNav
│   └── admin/             AdminShell, ConfirmDialog
├── pages/
│   ├── Home.jsx           curated storefront home
│   ├── ProductListing.jsx catalogue with URL-driven filters, facets, sort, pagination
│   ├── ProductDetail.jsx  gallery, variants, specs, offers, wishlist, reviews, related
│   ├── Cart.jsx           guest/signed-in cart, quantity stepper, coupon picker
│   ├── Checkout.jsx       address → payment → review (COD)
│   ├── OrderSuccess.jsx, Orders.jsx, OrderDetail.jsx
│   ├── Wishlist.jsx, Coupons.jsx, Support.jsx
│   ├── SignIn / SignUp / VerifyOtp / ForgotPassword / ResetPassword
│   ├── Profile.jsx        display page, avatar, saved addresses
│   ├── EditProfile.jsx    edit page (name, phone, email, password)
│   ├── AuthCallback.jsx   receives ?code= from OAuth, exchanges it, merges guest cart
│   ├── NotFound.jsx, ServerError.jsx, LoaderPreview.jsx (dev only)
│   └── admin/             AdminSignIn, AdminUsers, AdminUserDetail, AdminCategories,
│                          AdminProducts, AdminProductForm, AdminInventory,
│                          AdminReviews, AdminCoupons, AdminOrders, AdminOrderDetail,
│                          AdminReturns, AdminHome
├── hooks/useCountdown.js  shared second-ticker (OTP timer, deals timer)
└── utils/                 money, offers, guestCart, orderStatus, date, phone, initials,
                           toast, useDialog, cropImage
```

`App.jsx` is worth reading first. It splits the app in two:

```jsx
<Route path="/admin/*" element={<Admin />} />   // no header, no footer
<Route path="*" element={<Storefront />} />     // header + main + footer
```

That is why the admin console has no shop chrome, and why `/admin/anything`
cannot accidentally fall through to the storefront.

Auth state lives in one place: `api/auth.js` keeps the short-lived access token
in memory (never in localStorage), stores only the public `user` marker in
localStorage, and relies on the httpOnly `refreshToken` cookie to renew after a
reload. `api/admin.js` does the same with `adminUser` and `adminRefresh`, so a
shopper and a staff session can coexist. `api/axios.js` retries a 401 once
after a shared renewal, and a `403 Account blocked` clears state and lands on
`/signin?blocked=1`.

---

## 4. One request, end to end

Take `POST /user/auth/register`, the first half of signup.

1. `app.js` mounts `authRoutes` at `/user/auth`.
2. `authRoutes.js` applies `authLimiter` and `validate(validateRegister)`.
3. `validateMiddleware` runs the validator, gets `{ email: "…" }` back, and if it
   is non-empty responds `400 { success:false, message:"Validation failed", errors }`
   — the frontend paints those under the fields.
4. `authController.register` takes the four fields off `req.body` and calls
   `authService.requestSignup`.
5. The service rejects a duplicate email with `409`, hashes the password with
   bcrypt, and hands `{ name, email, phone, passwordHash }` to
   `otpService.issue` as the **payload**.
6. `otpService` makes a 6-digit code with `crypto.randomInt`, upserts one `Otp`
   document for `email + purpose`, sets `expiresAt = now + 120s`, and mails it.
7. The response is `201 { data: { email, expiresIn: 120 } }`. **No token.**

Step 7 is the part people ask about. Registration does not create a user. It
reserves a pending signup, with the password already hashed, inside the OTP
document. The `users` row is only written once the code is proven — so an
unverified email can never hold an account.

The same layering carries the shopping flows: `POST /user/checkout` runs
`route → protect → controller → couponService.checkout → couponService.quote
→ cart/coupon/order models`; `POST /admin/products` runs `protect → adminOnly
→ multer → validate → controller → productService → model`.

---

## 5. Data model

Twenty Mongoose models. Every relationship is explicit; indexes are declared
in the model files.

| Collection | Model | What it holds |
|---|---|---|
| `users` | `User` | accounts, providers, roles, block flag, avatar, wishlist, emailVerified, wallet balance, token version |
| `addresses` | `Address` | saved delivery addresses, always scoped by `userId` |
| `otps` | `Otp` | pending signup / reset / email-change codes + payload |
| `refreshtokens` | `RefreshToken` | one row per session: hashed refresh token, expiry, rotation chain |
| `revokedtokens` | `RevokedToken` | revoked access-token `jti` until expiry (TTL) |
| `oauthcodes` | `OauthCode` | hashed single-use OAuth redirect codes (2 min TTL) |
| `categories` | `Category` | category name, slug, status, system flag (`Uncategorized`) |
| `products` | `Product` | catalogue row, images, base price/MRP, stock, specs, sale window, home placement |
| `variants` | `Variant` | per-product options (storage/colour + hex), own SKU, price, stock, images |
| `carts` | `Cart` | signed-in cart or guest cart keyed by `sessionId`, items, coupon codes, expiry |
| `coupons` | `Coupon` | code, discount rules, scope, city/state eligibility, stack group, limits |
| `couponuses` | `CouponUse` | one row per coupon used on an order (for per-user limits) |
| `offers` | `Offer` | catalogue/cart offers and referral offers (code, token, value, usage cap) |
| `orders` | `Order` | order snapshot, items, address, discounts, totals, status history |
| `wallettransactions` | `WalletTransaction` | append-only wallet ledger (refunds, wallet pay, referral reward/clawback) |
| `referralrewards` | `ReferralReward` | one pending/released/cancelled reward per referred user and its order |
| `paymentattempts` | `PaymentAttempt` | Razorpay/simulator attempts, captured-but-unplaced records (TTL) |
| `ratelimitcounters` | `RateLimitCounter` | shared Mongo rate-limit buckets (TTL) |
| `reviews` | `Review` | product review, rating, body, images, helpful votes, moderation status |
| `homeconfigs` | `HomeConfig` | one `home` document: featured/bestseller slot counts |

### `users`

| Field | Type | Notes |
|---|---|---|
| `name`, `email`, `phone` | String | `email` unique, lowercased; `phone` is required at signup, `null` for an SSO account until the user adds one |
| `passwordHash` | String | bcrypt, cost 10; random for SSO-only accounts |
| `provider` | `local` / `google` | how the account signs in |
| `providerId` | String | the id at that provider; `provider + providerId` is how SSO finds you |
| `role` | `user` / `admin` | checked by `adminMiddleware` |
| `isBlocked` | Boolean | re-read on **every** request by `authMiddleware` |
| `avatar` | `{ url, publicId }` | `url` is served; `publicId` is the storage key used to delete the old image |
| `wishlist` | `[Product]` | saved product ids; returned only when active |
| `emailVerified` | Boolean | true after OTP signup or SSO |
| `walletBalance` | Number | rupee balance; may go negative only after a referral clawback |
| `tokenVersion` | Number | bumped on password change/reset; access tokens with an older `tv` are rejected |
| `referralOffer`, `referralCode` | ObjectId / String | the live referral recorded at signup, claimed on the first order with a positive total |

`mustChangePassword` was removed on 2 Dec 2026. It was never set, never read,
and the account page that could have satisfied it no longer exists.

### `addresses` and `otps`

`addresses`: `userId` (indexed), `name`, `label`, `address`, `city`, `state`,
`pin`, `phone`, `isDefault`. Every query is scoped by `userId`, so there is no
endpoint that can read or write another user's row.

`otps`: `email`, `purpose` (`signup` / `reset` / `email-change`), `code`,
`payload`, `attempts`, `expiresAt`. A **unique index on `email + purpose`**
means a signup code, a reset code and an email-change code for the same
address can never overwrite each other, and a second code replaces the first.
A TTL index on `expiresAt` cleans expired rows. `payload` is what makes resend
cheap: for signup it holds the hashed password and typed details.

### Catalogue: `categories`, `products`, `variants`

- `Category`: `name`, unique `slug`, `status` (`active` / `unlisted` /
  `deleted`), `isSystem` (the `Uncategorized` fallback cannot be blocked or
  deleted). Deleting a category moves its products to `Uncategorized`; a
  blocked category hides its products from shoppers.
- `Product`: unique `slug`, `category`, 3–10 `images` (`url` + `publicId`),
  `mrp`, `price` (`<= mrp`), `stock`, `highlights`, `specs` (display, battery,
  network, RAM/storage arrays, camera, special features…), `codEligible`,
  `status` (`active` / `unlisted` / `deleted`), `mergedInto` (for duplicate
  redirects), `discount` (`percent`/`flat` with optional `startsAt`/`endsAt`),
  `homePlacement` (`none` / `hero` / `featured` / `bestseller` / `deal`),
  `homeRank`, `rating: { average, count }`.
- A **sale is a window, not a stored price**: `utils/pricing.js` computes the
  effective price and discount percent on every read, so a sale starts and
  ends without a write job.
- `Variant`: `product` (indexed), unique lowercased `sku`, `attributes`
  (`storage`, `colour`, `colourHex` as lowercase `#rrggbb` or empty), `mrp`,
  `price`, `stock`, `images`, `isDefault`, `status` (`active` / `unlisted`).
  Every product gets a default variant; up to 10 options are allowed, each with
  up to ten images. An option saved with an empty image list stores the
  product's images, so the fallback survives a reload. The product's stored
  `stock` is kept in sync from its active variants by `variantService.syncProduct`.
  Cart and checkout store the variant when present and decrement both variant
  and product stock.

### `carts`

`user` (sparse unique) and `sessionId` (sparse unique, for guests), `items[]`
of `{ product, variant, quantity }`, `couponCodes`, `addressId`, `expiresAt`.
Guest carts get a TTL index on `expiresAt` (7 days after the last write);
signed-in carts keep `expiresAt: null` and are never removed. Line quantity is
capped at `min(stock, 10)`. Stock is never changed by cart operations — only
checkout decrements it.

### `coupons` and `couponuses`

`Coupon`: unique uppercase `code`, `description`, `type` (`flat` / `percent`),
`value` (percent ≤ 100), `maxDiscount`, `minCartValue`, `expiresAt`, `maxUses`,
`maxUsesPerUser`, `usedCount`, `scope` (`all` / `category` / `product`) with
`categoryIds` / `productIds`, `eligibleCities` / `eligibleStates`, `stackGroup`
(`catalog` / `payment` / `category`), `isActive`, `createdBy`.
`CouponUse` records `{ coupon, user, orderRef }` so per-user usage can be
counted. At most 5 codes are quoted in one request; a duplicate stack group is
rejected.

### `orders`

`orderRef` (unique, `SV-<timestamp>-<hex>`), `user`, `items[]` with product,
variant, variant label, name, mrp, price, quantity, lineTotal, per-line
`status` (`active` / `cancelled` / `return_requested` / `returned`),
`cancelReason`, `returnReason`, `returnStatus` (`none` / `requested` /
`approved` / `rejected`), `stockRestored`; a **snapshot** of the delivery
address; `discounts[]` (code + amount); `subtotal`, `totalDiscount`, `total`;
`status` (`placed` / `shipped` / `out_for_delivery` / `delivered` /
`cancelled` / `returned`); `paymentMethod` (`cod` / `razorpay` / `wallet`);
`paymentStatus`, `refundedAmount`, `statusHistory[]`; `deliveredAt`,
`cancelledAt`. Indexes on `{ user, createdAt }` and `{ status, createdAt }`.
Item lines deliberately have no `_id`; the API addresses them by position in
the stored order. `utils/migrateOrders.js` maps legacy `pending`/`packed` rows
to `placed` and backfills `deliveredAt` on delivered rows that lack it.

### `reviews`

Unique index on `{ product, user }` (one review per shopper per product).
Fields: `rating` 1–5, `title`, `body`, `images` (up to 3), `helpfulBy[]`,
`status` (`pending` / `approved` / `rejected`). Reviews publish as `approved`
immediately; `reviewService.recalcRating` recomputes the product's cached
`rating.average` and `rating.count` from approved reviews whenever one is
created or moderated.

### `refreshtokens`, `revokedtokens`, `oauthcodes`, `homeconfigs`, `referralrewards`

- `RefreshToken`: one row per signed-in session, storage of only the SHA-256
  hash (`tokenHash` unique), `user`, `remember` (default true), `expiresAt`
  (30 days when remembered, 1 day otherwise, TTL index), `revokedAt`,
  `replacedBy`. Rotation revokes the old row and inserts the new one in one
  transaction, keeping the remembered flag; replaying a rotated token revokes
  every live row for that user.
- `RevokedToken`: `jti` (unique), `expiresAt` (TTL index). Every access JWT
  carries `{ id, role, jti, tv }`; `protect` rejects a token whose `jti` is
  listed or whose `tv` differs from `User.tokenVersion`. Logout revokes only
  that access token; password change bumps `tokenVersion` (killing every other
  access token) and revokes all other refresh rows; password reset bumps it and
  revokes every session.
- `OauthCode`: `codeHash` unique, `user`, `expiresAt`, `usedAt` - hashed,
  single-use, two-minute code so the OAuth redirect URL never carries a JWT.
- `HomeConfig`: one `key: "home"` row with `featured` and `bestseller` slot
  counts (1-12, default 4). Hero and Deal are one slot each by design.
- `ReferralReward`: `user`, `offer`, `orderRef` (unique per order), `amount`,
  `title`, `status` (`pending` / `released` / `cancelled`), `releaseAt`,
  `releasedAt`. A partial unique index allows only one `pending`/`released`
  reward per user. The first order with `total > 0` creates a pending reward
  (wallet balance is untouched) and consumes the offer slot. Delivery sets
  `releaseAt = deliveredAt + RETURN_WINDOW_DAYS` (default 7); undoing delivery
  clears it. A return request holds the release; cancelling or fully returning
  the order before release cancels the reward and frees the offer slot. A
  scheduled release (`releaseDueReferralRewards`, run hourly and lazily on
  wallet summary/checkout) credits the wallet once `order.status === delivered`,
  `releaseAt <= now`, no line is `return_requested`, at least one line is
  still `active` and the order's `netRealized > 0`. After release, the wallet
  ledger's `referral_clawback` row reverses the reward once if the order is
  later fully refunded/cancelled (balance may go negative). `GET /user/wallet`
  returns `pendingReferralTotal` and `pendingReferrals[]` alongside the
  balance and ledger.

---

## 6. Portal 1 — Git setup

Repository: `github.com/nabhan-007/samverse`.

```
main            ← the integration branch
└── feature work  ← squash commits, grouped by block
```

- History reads as a build log: squash commits are named for the block, and
  the number in early titles is a GitHub PR number (#1–#29); later local squash
  merges keep the same numbering convention (#30 onward), so the number in
  those titles is not a GitHub PR number.
- GitHub Actions (`.github/workflows/ci.yml`) runs on every push to `main` and
  on pull requests: backend tests on a `mongo:8.0` replica set, frontend
  lint + Vitest + build, and the Playwright e2e suite.
- `backend/.env`, `node_modules`, `dist` and `uploads` are gitignored.
  `frontend/.env` is committed on purpose: it holds only `VITE_API_URL=/api`.
  No secret has ever been committed.

---

## 7. Portal 2 — Admin side

### Sign in and admin session

`/admin/login` → `POST /admin/auth/login` (rate-limited) → `adminController.login`
→ `authService.login` (the same function shopper login uses) → then a check
that `role === "admin"`, otherwise `403 Admin access only` and the refresh row
just created is revoked. Staff sign-in uses `adminRefresh` httpOnly cookie and a
memory-only access token; the frontend `adminApi` (`api/admin.js`) stores only
the non-secret `adminUser` marker in localStorage and renews via
`POST /user/auth/refresh` with `{ scope: "admin" }`. A shopper session and a
staff session can coexist in one browser.

### Admin screens

| Route | API | What it does |
|---|---|---|
| `/admin/users`, `/admin/users/:id` | `GET/PATCH/DELETE /admin/users…` | search, paginate, sort, block/unblock, detail, edit name/phone, delete |
| `/admin/categories` | `/admin/categories` | list, create, edit, block/unblock, soft delete + restore |
| `/admin/products`, `/admin/products/new`, `/admin/products/:id` | `/admin/products` | catalogue table, filters, status toggle, soft delete/restore, full product editor with images, specs, sale window, placement, variants |
| `/admin/inventory` | `/admin/products` + stock patches | inline product/variant stock editing, low-stock/out-of-stock filters |
| `/admin/reviews` | `/admin/reviews` | moderation queue: filter status, search title/body/shopper/product, approve/reject |
| `/admin/coupons` | `/admin/coupons` | create/edit coupon rules, toggle active, search, paginate |
| `/admin/orders`, `/admin/orders/:orderRef` | `/admin/orders` | search by order ref/customer email, status + sort filters, returns queue, detail, status transitions, return approve/reject |
| `/admin/returns` | `/admin/orders?return=all` + return decision | its own pending-returns page: order ref, customer, item, reason, requested date, state, approve/decline |
| `/admin/home` | `GET/PUT /admin/home` | pick and reorder hero/deal/featured/bestsellers, set featured/bestseller slot counts |

`AdminShell` redirects to `/admin/login` when there is no `adminUser` marker;
an unknown `/admin/*` URL renders a 404 inside the shell.

### User management

`GET /admin/users?search=&page=&limit=&sort=` → `adminService.listUsers`:

- Search builds `$or` over name/email/phone with `escapeRx` on the input; the
  input has an ✕ that resets the query and page. `escapeRx` escapes regex
  metacharacters before `new RegExp(...)`, so typing `.*` or `(` searches for
  those characters literally instead of crashing the server or widening the
  query. Typing is debounced 350 ms and a new search resets to page 1.
- `skip((page-1)*limit).limit(limit)` plus `countDocuments` returns
  `pagination`; `sort` supports latest (default `createdAt: -1`), oldest and
  name. The compact pager offers 10 / 25 / 50 rows per page, a `1–10 of N`
  range and chevrons, with Previous/Next buttons at the bottom.
- `PATCH /admin/users/:id/block|unblock` flips `isBlocked`; the UI opens
  `ConfirmDialog` first.
- `GET /admin/users/:id` returns the account plus addresses. `PATCH` reuses
  `validateProfileUpdate` and `normalizePhone`, so the admin edits **name and
  phone** under the shopper's rules. Email is deliberately not editable —
  ownership is proved by a code sent to the new address.
- `DELETE /admin/users/:id` refuses with `409` when the shopper has any order
  (orders are financial records; block the account instead). Otherwise it
  removes the user, addresses, cart, refresh tokens and uploaded photo. Only
  `role: "user"` rows are touchable, so an admin id answers `404`.

### Admin catalogue, orders and other tools

- **Categories**: list with active product counts, create (unique name/slug),
  rename, block/unblock (`unlisted` hides products and the category from
  shoppers), soft delete (moves products to `Uncategorized`) and restore. The
  system `Uncategorized` row cannot be blocked, renamed or deleted.
- **Products**: list supports search, status view (`active` / `deleted`),
  category filter and stock filter (`low` = 1–5, `out` = 0, `in` > 0), with a
  low-stock callout and active deal list. `AdminProductForm` is a full page
  (not a modal) using `react-hook-form` with server-mirrored validation;
  fields cover name/slug/category/description/brand, 3–10 images (uploads go
  through `imageStore`), MRP/price/stock, highlights, specs, COD eligibility,
  automatic sale (percent/flat + window), home placement/deal end, and up to 10
  variants (SKU, storage, colour + hex swatch, price, stock, images, default
  flag). An option row can tick the product's images or upload its own, up to
  ten; saved rows upload and remove immediately, new rows queue files until the
  save creates the option.
  Status toggle switches active/unlisted; delete is soft (hidden, restorable).
  Editing applies shared product fields to variants and recalculates product
  images safely; stock edit on the product endpoint refuses when a product has
  multiple active variants and points to option stock instead.
- **Inventory**: `/admin/inventory` lists active products with stock states,
  supports all/low (≤5)/out filters, and saves product or per-option stock
  inline via `PATCH /admin/products/:id/stock` or
  `PATCH /admin/products/:id/variants/:variantId/stock`.
- **Reviews**: default list view is `approved`; filters `pending`, `rejected`
  or `all` are available. Search matches title, body, shopper name and product
  name using escaped regex; approve/reject recalculates the product rating.
- **Coupons**: search by code, paginate, create/edit every rule field, toggle
  active. Validation rejects duplicate codes (409) and invalid values.
- **Orders**: list supports search (order reference or customer email, uncapped
  user lookup), status filter, sort (`date_desc` default, `date_asc`,
  `total_desc`, `total_asc`), returns-requested queue (`?return=requested`),
  pagination and an active-filter clear. The detail page shows user, items,
  address snapshot, discounts, totals, status history and actions: advance
  `placed → shipped → out_for_delivery → delivered` (buttons "Mark shipped",
  "Mark out for delivery", "Mark delivered"), step back one status with a
  confirm dialog, cancel (allowed from `placed` only; restocks all active lines
  and releases coupons), and approve / reject pending return items. Admin
  cannot manually pick `returned`; returns move through the return review
  (approve restocks once via `stockRestored`, reject returns the line to
  `active`). A deleted shopper shows as "Deleted account" rather than breaking
  the row.
- **Home**: `GET /admin/home` returns all active products grouped by section
  plus slot limits; `PUT` saves the whole layout in one `bulkWrite` (assigns
  placement + rank, clears products that left the page in the same operation)
  and updates `HomeConfig` featured/bestseller counts 1–12.

### Admin credentials

The admin is seeded from `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
`backend/.env` (`npm run seed:admin`). There is no self-service account page:
rotating a leaked login means editing the env values and rerunning the script,
which also demotes every other admin so the old address loses access. The
seeded account cannot be blocked or deleted from the console because
`/admin/users` only touches `role: "user"` rows.

---

## 8. Portal 3 — User side

### Home — curated, not static

`/` renders `pages/Home.jsx` from `GET /products/home`. Six areas: hero banner
(one product), category tiles (from the API, excluding `Uncategorized`), a
Deal of the Day with a live countdown (hidden when no active deal or the deal
end passed), Featured Products, Best Sellers, and Recently Viewed (from
`localStorage` browsing history, hidden when empty). Product choice and order
come from `Product.homePlacement` + `homeRank`, and section sizes from
`HomeConfig`; all of it is changed in the admin "Home page" screen, never in
code. The old hardcoded `data/products.js` was deleted (only the `rupees`
helper survived, moved to `utils/money.js`).

### Catalogue — listing, search and facets

`/products` → `GET /products`. The seed (`npm run seed:catalog`) loads 51
Samsung products from `backend/seed-assets/products/manifest.json` (18 phones,
10 tablets, 13 watches, 10 earbuds), idempotently: re-running updates rows and
soft-deletes seeded rows no longer in the manifest. With all five `R2_*` keys
set it writes R2 URLs; otherwise photos copy into
`backend/uploads/products/seed/`. Sources are recorded in `ATTRIBUTION.md` beside
the manifest; the photos are Samsung press photography for this learning demo
only — replace them before any public or commercial deployment.

- All listing state is in the URL: `search`, `category` slug, `sort`, `page`,
  `minPrice`/`maxPrice`, `batteryMin`, and facet groups (`displayType`,
  `refreshRate`, `ram`, `storage`, `connectivity`, `special`). Links are
  shareable and survive reload, Back and Forward.
- Search is server-side escaped-regex on product name. Category accepts slug
  or ObjectId and only active categories are visible; inactive categories and
  unlisted/blocked products are excluded.
- Facet counts are computed inside MongoDB aggregations over the base filter
  (with the current facet skipped), so only counts travel back, not documents.
  Price and battery are range filters; COD filters `codEligible`.
- Sort: Featured (default) ranks admin placement (`deal`, `featured`, `hero`,
  `bestseller`), then rating, then newest; other options are latest,
  price low→high, price high→low, name A→Z, name Z→A. `SortDropdown` replaces
  the native select. Pagination is 12 per page, capped at 50.
- The sidebar is collapsible/sticky on desktop and stacks on mobile; active
  filters appear as removable chips. Product cards show effective price, MRP
  strike-through, discount badge, stock state, COD badge, wishlist heart and an
  add-to-cart control (quantity limited to `min(stock, 10)`).

### Product detail

`/products/:id` → `GET /products/:id` returns `{ product, related }` (four
newest active products in the same category). Deleted or missing → `404`;
unlisted or blocked category → `409 PRODUCT_UNAVAILABLE`, which
`ProductDetail.jsx` shows as a toast and redirects to `/products`; a merged
duplicate follows `mergedInto` to its active parent. The page shows the gallery
(the selected option's own images when it has them, else the product gallery),
variant selector (storage/colour labels with a
14px swatch when the hex is set, default option, disabled sold-out option,
per-option stock), price/MRP and discount, stock and low-stock notice, highlights,
grouped spec table, live coupon offers applicable to the product
(`GET /products/coupons` filtered by `utils/offers.js`), wishlist toggle, related
products, Recently Viewed history in localStorage, **Buy now** / **Add to cart**,
and the reviews section. Reviews are covered below.

### Signup and login with validation

- `/signup` collects name, phone, email, password, confirm.
- Validation runs **twice**: `validators/authValidator.js` on the server, and
  the same rules inline in the form so errors show before a round trip. The
  server copy counts.
- Rules: name 3+ characters and no digits; a 10-digit mobile starting 6–9, with
  or without `+91` (stored canonical `+91XXXXXXXXXX`); password 8+ with upper
  case, lower case and a digit; passwords must match.
- `/signin` → `POST /user/auth/login`. A wrong email and a wrong password return
  the **same** `401 Invalid email or password`, so the response cannot be used
  to discover registered addresses. Success returns `{ token, user }` and sets
  the httpOnly refresh cookie; the access token stays in JavaScript memory.
- Rate limiting: credential and OTP endpoints (`register`, `verifyotp`,
  `resendotp`, `forgotpassword`, `verify-reset-code`, `newpassword`, `login`,
  `admin/auth/login`) share `authLimiter` at 50 requests per 15 minutes per IP.
  `/user` and `/cart` non-GET requests use `generalLimiter` at 300 per 15
  minutes per IP (skipped in `NODE_ENV=test`). GET/HEAD/OPTIONS pass.

### Signup with OTP (timer and resend)

1. `/signup` submits → `POST /user/auth/register` → `201 { expiresIn: 120 }`.
2. The SPA navigates to `/verify-otp` with `{ email, expiresIn }` in router state.
3. `useCountdown` ticks down from 120 and shows `Expires in 01:45`.
4. `POST /user/auth/verifyotp` checks in this order: **exists → expired → too
   many attempts → wrong code → correct**. A wrong code returns
   `400 Invalid code. N attempts left.`
5. On success the OTP document is deleted, the user is created with
   `emailVerified: true`, and `{ token, user }` comes back plus the refresh
   cookie.
6. When the timer hits zero the screen says **Code expired** and enables
   **Resend code**, which calls `POST /user/auth/resendotp`. Resend re-issues a
   code against the stored payload, so the form does not need to be retyped.
7. `/verify-otp` and `/reset-password` send a signed-in visitor to `/` unless
   their own success screen is up, so pressing Back after verifying cannot
   bring back a spent code form.

Limits: 120 s TTL, 5 attempts, one document per `email + purpose`.

### Single sign-on (Google)

No Passport. The code flow is done by hand in `services/oauthService.js` and
`controllers/oauthController.js`:

1. `GET /user/auth/google` builds the provider URL with a random `state` stored in
   an **httpOnly SameSite=Lax cookie**, then redirects.
2. The provider returns to `GET /user/auth/google/callback` with `code` and
   `state`. A mismatched `state` is rejected — that is the CSRF guard.
3. The code is exchanged for an access token (`POST` with a form body), then
   the Google profile is fetched.
4. The account is resolved in this order: match `provider + providerId` → match
   by email (and link the provider onto the existing row) → otherwise create a
   new user with a random password hash and `emailVerified: true`.
5. The API stores a hashed, single-use code (two minutes) and redirects to
   `${FRONTEND_URL}/auth/callback?code=…`, never with a token.
   `AuthCallback.jsx` posts the code to `/user/auth/oauth/exchange`, receives the
   access token (memory only), the response sets the refresh cookie, profile is
   loaded, any guest cart is merged, and the shopper lands on the next page.
   A replay of an already-used code lands home when a session exists instead of
   showing a failure.

The provider's profile photo is copied into `avatar.url` only when the account
has no photo of its own, so an upload always wins. Provider URLs can expire; the
`Avatar` component falls back to initials when the image stops loading.

A safe relative `?next=` path is kept in an httpOnly `oauth_next` cookie across
the provider round trip and passed through to `/auth/callback`. `next` is
validated on both ends (must begin with `/`, no `//`, no backslash, not `/admin`).

### Forgot password

`/forgot-password` → `POST /user/auth/forgotpassword` issues a `reset` code →
`/reset-password` asks for the code first. **Verify code** calls
`POST /user/auth/verify-reset-code`, which checks the code **without spending it**
(`otpService.verify({ consume: false })`). Only then do the password fields
appear; **Update password** sends the same code to
`POST /user/auth/newpassword`, which verifies it again, deletes it and saves the
new hash. Reusing a code after it has been used returns
`400 No active code. Request a new one.` Changing the password revokes every
existing refresh session and issues a fresh one.

An unknown email and a known email get the same `200` body (`email`,
`expiresIn`); only a real account gets a code, and the reset mail is dispatched
after the response so SMTP timing cannot reveal whether an account exists. A
failed background send deletes the undelivered code so a retry is not stuck
behind the 60-second cooldown.

### Profile

Two pages, as the module asks.

- **`/profile` — display.** Avatar (click to replace), name, phone, email, member
  since, the saved address list, and buttons to edit or sign out.
- **`/profile/edit` — edit.** Name and phone with a **Save Profile Changes**
  button in the page header, the registered email with a verified badge, the
  change-email flow, and the change-password form. **Cancel** returns without
  saving.

| Detail | How |
|---|---|
| Profile image | `POST /user/profile/avatar`, `multipart/form-data`, multer holds the file in memory and `imageStore` saves it to R2 (or local `/uploads/products`); the previous image is deleted after a successful save; 2 MB, jpg/png/webp |
| Address | shown on the display page, managed through `AddressModal` |
| Email change | `POST /user/email-change` issues a code to the **new** address with `payload: { userId }`; `POST /user/email-change/verify` checks the code, checks it belongs to this user, checks the address is free, then swaps it |
| Change password | `PUT /user/change-password` needs the current password; SSO accounts are refused because they have no password to change |

Splitting the pages matters for more than tidiness: the display page is a read
surface, so the destructive and multi-step actions (email change, password
change) are one click away instead of permanently on screen.

### Address management

`GET/POST /user/addresses`, `PUT/DELETE /user/addresses/:id`.

- Every query carries `userId: req.user.id`.
- Exactly one default: the first address is forced to default, setting a new
  default unsets the rest, deleting the default promotes the newest remaining
  one.
- Delete is a two-step confirm in the UI (`Delete` → `Confirm delete` / `Keep`),
  so nothing is destroyed on a single misclick.
- `AddressForm` is reused in checkout to add/edit an address without leaving
  the flow.

The PIN field has an optional **Verify** button: `GET /user/pincode/:pin` asks
India Post's free directory (`api.postalpincode.in`) and answers the district and
state, filling the city when it is empty. It is advisory — a slow or unreachable
directory returns `502` and never blocks saving an address; six digits are still
enforced on save.

### Cart and guest cart merge

Carts live in the `carts` collection, not on the User document.

- **Signed-in shopper**: one cart keyed by `user`. `GET/POST/PATCH/DELETE
  /user/cart…` adds by product + optional variant, updates quantity, removes a
  line, and returns `{ items, count, subtotal, couponCodes, addressId }`.
  Each line reports `available` (`status === "active" && stock > 0`) plus
  `stock`, `status`, `variantLabel` and `lineTotal`; unavailable lines remain
  visible in the cart and block checkout.
- **Guest**: `utils/guestCart.js` stores a random `cartSessionId` in
  localStorage and calls `GET/POST/PATCH/DELETE /cart…` with an
  `x-cart-session` header. The server stores the guest cart by `sessionId` and
  pushes `expiresAt` out 7 days on every write (TTL index removes abandoned
  carts). No cart items live in localStorage; only the session id does.
- **Merge on login**: every successful sign-in path calls `mergeGuestCart()`
  from the frontend: it reads the guest cart, posts `{ items, sessionId }` to
  `POST /user/cart/merge`, and deletes the guest server cart. The server adds
  each item (up to 20), respects stock/quantity caps, and returns a `skipped`
  list with reasons. A rejected line whose product/variant still exists is
  restored into the user's cart as an unavailable line so it is not silently
  lost (toast reports why); a deleted product or invalid variant id is dropped.
- **Quantity rule**: `setQuantity` requires a whole number ≥ 0; 0 removes the
  line; non-zero is capped at `min(stock, 10)` with a clear 400 message.
  Adding to cart never changes stock.
- **Page**: item rows with stepper, remove, unavailable notice, coupon code
  form + **View applicable coupons** modal (applicable offers first with
  computed saving and one-tap apply, ineligible offers with reasons), summary,
  **Proceed to checkout**, or **Sign in to checkout** for guests.

### Wishlist

`users.wishlist` stores product ids. `GET /user/wishlist` returns active items
with image, price, MRP and stock; `POST /user/wishlist/:id` toggles save;
`DELETE /user/wishlist/:id` removes. Product cards and the detail page show a
heart state from `ShopContext`; adding a product to the cart automatically
removes it from the wishlist. `/wishlist` lists saved products with **Move to
cart** (adds to cart then removes from wishlist, refusing when out of stock) and
Remove. Guests are prompted to sign in; the page is account-only.

### Coupons

- `GET /products/coupons` is the public list of live coupons (active, not
  expired) for the `/coupons` page: copy a code, see min cart, expiry and
  scope. Product detail reads the same list and filters it with
  `utils/offers.js` to show the offers applicable to that product.
- `POST /user/coupons/quote { codes, addressId }` re-checks up to 5 codes
  against the shopper's cart and selected address (or default/latest address).
  `couponService.checkCoupon` enforces active state, expiry, `minCartValue`,
  `maxUses` (usedCount), `maxUsesPerUser` (counted from `CouponUse` rows), one
  coupon per `stackGroup`, city/state eligibility, and scope (`all`, category
  ids, or product ids) computed on eligible line totals. Percent discounts
  honour `maxDiscount`, discounts are rounded and cannot exceed the eligible
  base, and total discount is capped at subtotal. The quote returns `applied`,
  `rejected` with reasons, and totals; checkout never trusts client-side
  numbers.
- `POST /user/coupons/applicable { addressId }` evaluates every live coupon
  against the cart/address and returns applicable (sorted by discount) plus
  ineligible with reasons.
- Admin CRUD lives at `/admin/coupons`; removing or toggling a coupon takes
  effect on the next quote. If an order is **fully cancelled**, its `CouponUse`
  rows and `usedCount` increments are released inside the same transaction;
  partial cancellations keep the discount they were placed with.

### Checkout, orders, cancel, returns and invoice

1. **Checkout** (`/checkout`, requires sign-in): three collapsible steps —
   **Delivery address** (pick or add/edit saved addresses; address changes
   re-quote coupons because city/state rules depend on it), **Payment** (Cash
   on delivery is the only method; no online payment is taken, delivery is
   free, taxes included), **Review & place order** (item list, coupon
   input/applicable chips, totals, place-order button disabled if any line is
   unavailable). `POST /user/checkout { codes, addressId, paymentMethod: "cod" }`.
2. **Server checkout** (`couponService.checkout`): runs `quote` again first so
   totals and all rules are current, then opens one MongoDB session with
   `withTransaction`:
   - claims the quoted cart lines by `_id` with `$pull` (if nothing is left,
     e.g. double submit, it fails `400 Your cart is empty`; lines added in
     another tab after the quote stay in the cart) and stores the chosen
     coupon codes/address on the cart;
   - for each line decrements variant stock (if variant) and product stock
     with exact conditional updates `{ stock: { $gte: quantity } }` — if either
     is short, the whole transaction throws and rolls back;
   - inserts `CouponUse` rows, increments each coupon's `usedCount` guarded by
     `usedCount < maxUses` (rejecting if the cap was raced), re-counts the
     user's uses inside the transaction after the increment (a parallel second
     checkout conflicts on the `Coupon` write, retries on a fresh snapshot and
     fails with "You have already used ..."), creates the `Order` with
     `status: "placed"` and status history, and when `total > 0` creates a
     pending `ReferralReward` for a stored referral (clearing
     `User.referralOffer` and consuming the offer slot; paid, COD and
     wallet-paid orders all qualify),
   - all writes commit or roll back together. This requires a replica set
     (Atlas in dev; local `rs0` in tests/CI). A lazy referral release sweep runs
     at the start of checkout.
   - returns `{ orderRef, ...quote }`; `orderRef` is
     `SV-<timestamp>-<hex>`. The client refreshes the cart and navigates to
     `/order-success/:orderRef`, which shows the reference, payment method,
     address and total.
3. **My orders** (`/orders`): `GET /user/orders?search=&page=&limit=` is
   always filtered by `user: req.user.id`; search matches order reference
   (`escapeRx`), latest first, pagination default 10 per page (max 50). Each
   row shows reference, date, item count, total, status badge.
4. **Order detail** (`/orders/:orderRef`): `GET /user/orders/:orderRef` is
   scoped by user (another user's reference answers `404`). Shows timeline
   from status history, item snapshots (images, variant label, price,
   quantity, per-item status), address snapshot, discounts, subtotal, total,
   and actions:
   - **Cancel** - allowed while order status is `placed` only (once `shipped`
     it can no longer be cancelled). `POST /user/orders/:orderRef/cancel
     { itemIndexes, reason }` cancels selected items or all (empty indexes =
     all); each line is cancelled once, stock is restored once guarded by
     `stockRestored`, and if every item is cancelled the order becomes
     `cancelled` with `cancelledAt`, a status history entry, and coupon usage
     released. Cancel is transactional and cancels any pending referral reward
     for the order.
   - **Return** - allowed only after the order is `delivered` and within
     `RETURN_WINDOW_DAYS` (default 7, whole number 0 or more) of `deliveredAt`;
     older requests fail `409` with `order.returnWindowClosed`.
     `POST /user/orders/:orderRef/return { itemIndexes, reason }` requires a
     reason of at least 10 characters; active items move to `return_requested`
     with `returnStatus: "requested"`. Returns do not restock yet.
     An admin decides via `POST /admin/orders/:orderRef/return` with
     `{ itemIndexes, decision: "approve"|"reject" }`: approve marks
     `returned` + restocks once (`stockRestored`), reject returns the line to
     `active` with `returnStatus: "rejected"`. If all lines are returned the
     order status becomes `returned` (with history). An open return holds a
     pending referral reward; full return cancels it, partial return keeps it
     when the order still realizes value.
   - **Invoice** — `GET /user/orders/:orderRef/invoice` returns a PDF built
     server-side with pdfkit (`utils/invoice.js`); cancelled/returned line
     amounts are struck through on the invoice. Download is account-scoped.
5. **Admin order flow**: `GET /admin/orders` lists every order (user name/email
   attached; deleted users show "Deleted account") with search, status/sort/
   returns filters and pagination. `PATCH /admin/orders/:orderRef/status`
   enforces the ladder `placed → shipped → out_for_delivery → delivered` plus
   a one-step undo (`shipped → placed`, `out_for_delivery → shipped`,
   `delivered → out_for_delivery`); admin can cancel from `placed` only
   (restocks all active lines and releases coupons). `delivered` stamps
   `deliveredAt` and schedules any pending referral reward for
   `deliveredAt + RETURN_WINDOW_DAYS`; undoing delivery clears both. `returned`
   is reachable only through return review. Admin detail exposes approve/reject
   buttons only for lines in `return_requested`.

Checkout accepts COD, Razorpay Checkout (test keys only; live keys are refused
until a verified webhook exists) or the wallet balance. Without Razorpay keys a
local simulator runs when `PAYMENT_SIMULATOR=true`. Paid orders refund to the
append-only wallet ledger (`WalletTransaction`) on cancel or approved return;
COD orders never move money. Delivery fee is free and taxes are included in the
demo.

### Reviews

`components/Reviews.jsx` on the product detail page.

- `GET /products/:id/reviews` returns approved reviews newest first (limit 50),
  a 1–5 star distribution and each review's author name/avatar, images,
  helpful count/state, `verifiedBuyer` flag (true when that shopper has an
  order containing the product), plus whether the current user marked it
  helpful.
- Signed-in shoppers submit `POST /user/reviews/:id` (`multipart/form-data`
  allowed): 1–5 rating, optional title, required body, up to 3 image files
  (each ≤ 2 MB, jpg/png/webp, saved through `imageStore`). One review per
  shopper per product (`409 You have already reviewed this product`). New
  reviews are published immediately as `approved`, and the product's
  `rating.average` / `rating.count` are recalculated from approved reviews.
- `POST /user/reviews/:reviewId/helpful` toggles the caller's helpful vote;
  a shopper cannot mark their own review helpful (`400`). The list updates in
  place.
- Admin `GET /admin/reviews?status=&search=&page=&limit=` defaults to
  `approved` and can view `pending`, `rejected`, `all`; search matches title,
  body, shopper name and product name with escaped regex. Approve/reject
  (`PATCH /admin/reviews/:id/approve|reject`) recalculates the product rating
  so rejected reviews stop counting.

### Support

`/support` is a static FAQ page listing practical answers (COD availability,
coupon rules, guest-cart merge, payment and refund options, reviews, returns).
It is informational only - there is no ticket system or contact inbox behind
it.

---

## 9. Portal 4 — Project structure

The requirement is separation of concerns (routes, controllers, models,
services) and consistent naming. Both are literal here:

- Every backend folder is named for its layer, and feature files follow
  `<feature><Layer>.js` — `authRoutes`, `authController`, `authService`,
  `authValidator`, `authMiddleware`; the same pattern holds for
  catalog/product/variant/category/cart/coupon/order/review/home.
- A feature never reaches across a layer. Routes import controllers; controllers
  import services; services import models. Nothing imports upward.
- Errors are one shape everywhere: services throw `Error` with a `.status`, and
  `middlewares/errorMiddleware.js` turns that into `{ success: false, message }`.
  Multer's file-size error, Mongo's duplicate key error, a bad ObjectId
  (`CastError`) and a schema `ValidationError` are mapped there too. Any 5xx
  message is replaced with `Something went wrong on our side. Please try
  again.` so driver/stack text never reaches the browser; 4xx messages written
  for the UI pass through.
- Validation lives in `validators/` as pure functions returning
  `{ field: message }`, which is why the same object can be rendered under the
  fields and returned as JSON. Product form rules are mirrored on the server
  (special-character rejection, positive whole numbers, price ≤ MRP, etc.).
- Cross-cutting helpers are small and shared: `utils/pricing.js` (live sale
  math), `utils/imageStore.js` (R2-or-local save/delete + backend switch),
  inline `escapeRx` helper in each service that builds a regex query,
  `utils/invoice.js` (pdfkit), `utils/phone.js`, `utils/token.js` +
  `utils/authCookies.js` (JWT/cookie scopes), `middlewares/rateLimitMiddleware.js`,
  and `middlewares/uploadMiddleware.js` (memory storage, 2 MB, jpeg/png/webp).
- Tests and CI: `backend/tests` uses Node's built-in test runner (32 files, 352
  tests) against the local `samverse_test` replica set; `frontend` uses Vitest
  + jsdom + Testing Library (362 tests in 62 files, API mocked); `e2e` uses
  Playwright Chromium (6 specs, 15 tests) against disposable `samverse_e2e`.
  CI runs all three in `.github/workflows/ci.yml`.

---

## 10. Portal 5 — Make it live

VS Code port forwarding, no hosting. Only **5173** is forwarded and set to
**Public**; the reviewer opens that one address. Express stays on localhost and
the Vite proxy sends `/api/*` to it, so there is one public origin, no CORS and
the refresh/OAuth cookies stay same-site.

The full procedure, including what to change in `.env` and in the two OAuth
consoles, is in `PORT-FORWARDING.md`. Three things that bite if forgotten:

- `frontend/.env` stays `VITE_API_URL=/api`; Vite only reads it at boot.
- `backend/.env` must set `API_URL` and `FRONTEND_URL` to the forwarded 5173
  origin (`API_URL` ends in `/api`), because the OAuth callback comes back
  through the proxy; `FRONTEND_URL` is also the CORS allow-list origin for
  credentialed requests.
- `vite.config.js` lists `server.allowedHosts: [".devtunnels.ms"]`. Vite rejects
  unknown `Host` headers, so without that entry the forwarded URL answers
  `Blocked request. This host is not allowed.`

Deployment/CD is deliberately not started. There is no deploy config in the
repo; `docs/CD-PROPOSAL.md` is a host comparison and outline (the recommended
shape is serving the built SPA from Express on one origin so the refresh
cookie stays same-origin). The owner picks the host first.

---

## 11. API reference

All responses are JSON. Success is `{ success: true, ... }`; failure is
`{ success: false, message }`, plus `errors: { field: message }` for validation.
`GET /health` answers `{ ok: true, service: "samverse-api" }` without touching
Mongo — the quickest way to check the API before forwarding a port.

### Auth — `/user/auth`

Credential/OTP routes are behind `authLimiter` (50 requests / 15 min / IP).

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/register` | name, email, phone, password, confirmPassword | `201 { data:{ email, expiresIn } }` |
| POST | `/verifyotp` | email, code | `200 { token, user }` + refresh cookie |
| POST | `/resendotp` | email | `200 { data:{ email, expiresIn } }` |
| POST | `/login` | email, password, remember (optional, default true) | `200 { token, user }` + refresh cookie |
| POST | `/forgotpassword` | email | `200` |
| POST | `/verify-reset-code` | email, code | `200` — code checked, not consumed |
| POST | `/newpassword` | email, code, password, confirmPassword | `200 { token, user }` + refresh cookie |
| POST | `/refresh` | `{ scope?: "admin" }` (cookie carries token) | `200 { token }`, rotates cookie |
| POST | `/logout` | `{ scope?: "admin" }` | `200`, revokes presented access token + deletes refresh row + clears cookie |
| GET | `/google` | `next` (optional relative path) | `302` to Google (state + next cookies) |
| GET | `/:provider/callback` | — | `302` to SPA `/auth/callback?code=…` |
| POST | `/oauth/exchange` | `{ code }` | `200 { token, user }` + refresh cookie |

### Profile, cart, orders — `/user` (Bearer access token; `protect` required)

Non-GET requests also pass `generalLimiter` (300 / 15 min / IP).

| Method | Path | Purpose |
|---|---|---|
| GET | `/profile` | own profile, never `passwordHash` |
| PUT | `/profile` | name + phone |
| POST | `/profile/avatar` | multipart image upload (2 MB) |
| PUT | `/change-password` | current + new password; revokes other sessions + old access tokens, returns fresh token |
| POST | `/email-change` | code to the new address |
| POST | `/email-change/verify` | confirm the new address |
| GET / POST | `/addresses` | list / add |
| PUT / DELETE | `/addresses/:id` | edit / remove |
| GET | `/pincode/:pin` | India Post lookup for the address form |
| GET | `/cart` | current cart lines, count, subtotal, couponCodes, addressId |
| POST | `/cart/merge` | `{ items, sessionId }` — merge guest cart, returns `skipped` |
| POST | `/cart/:id` | add product (optional `variantId`, quantity) |
| PATCH | `/cart/:id` | set quantity (0 removes; capped at `min(stock, 10)`) |
| DELETE | `/cart/:id` | remove line (`?variantId=`) |
| GET | `/wishlist` | saved active products |
| POST | `/wishlist/:id` | toggle save |
| DELETE | `/wishlist/:id` | remove from wishlist |
| POST | `/reviews/:id` | submit review (multipart allowed, up to 3 images) |
| POST | `/reviews/:reviewId/helpful` | toggle helpful vote |
| POST | `/coupons/quote` | `{ codes, addressId }` — validate ≤5 codes, return totals |
| POST | `/coupons/applicable` | `{ addressId }` — applicable / ineligible for cart |
| POST | `/checkout` | `{ codes, addressId, paymentMethod: "cod" }` — transactional order |
| GET | `/orders` | own orders + search, page, limit |
| GET | `/orders/:orderRef` | own order detail + timeline |
| POST | `/orders/:orderRef/cancel` | `{ itemIndexes, reason }` — before dispatch |
| POST | `/orders/:orderRef/return` | `{ itemIndexes, reason }` — delivered only, reason ≥10 chars |
| GET | `/orders/:orderRef/invoice` | PDF invoice (blob) |

### Catalogue — `/products` (public)

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | list: `search`, `category`, `sort`, `page`, `limit`, `minPrice`, `maxPrice`, `batteryMin`, facet params, `cod`; returns products, categories, facets, pagination |
| GET | `/home` | curated home: `hero`, `deal`, `featured`, `bestsellers`, `categories` |
| GET | `/coupons` | live active coupons for the `/coupons` page |
| GET | `/:id/reviews` | approved reviews + star distribution + verified-buyer flags |
| GET | `/:id` | product + 4 related; follows `mergedInto`; 409 `PRODUCT_UNAVAILABLE` if unlisted/blocked |

### Guest cart — `/cart` (public, `x-cart-session` header)

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | guest cart lines + summary |
| POST | `/:id` | add product (optional variantId, quantity) |
| PATCH | `/:id` | set quantity |
| DELETE | `/:id` | remove line (`?variantId=`) |

### Admin — `/admin`

All routes except `/auth/login` require `protect` + `adminOnly` (Bearer admin
access token; admin refresh cookie is separate).

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login` | staff sign-in (authLimiter); sets `adminRefresh` cookie |
| GET | `/users` | `search`, `page`, `limit`, `sort` (`latest` / `oldest` / `name`) |
| GET | `/users/:id` | one user plus their addresses |
| PATCH | `/users/:id` | edit name and phone |
| PATCH | `/users/:id/block`, `/users/:id/unblock` | block / unblock |
| DELETE | `/users/:id` | delete user + addresses/cart/tokens/photo; 409 if orders exist |
| GET / POST | `/categories` | list (search, status, page, limit) / create |
| PATCH | `/categories/:id` | update name/slug |
| DELETE | `/categories/:id`, PATCH `/categories/:id/restore` | soft delete (moves products) / restore |
| PATCH | `/categories/:id/status` | block/unblock (`active` / `unlisted`) |
| GET | `/products` | list: `search`, `status`, `category`, `stockMode`, `page`, `limit` |
| GET | `/products/:id` | admin product view (including variants) |
| POST / PATCH | `/products`, `/products/:id` | create/update (multipart images) |
| PATCH | `/products/:id/status`, `/products/:id/restore` | toggle status / restore deleted |
| DELETE | `/products/:id` | soft delete |
| PATCH | `/products/:id/stock` | product-level stock (single-option products only) |
| PATCH | `/products/:id/variants` | replace variants (up to 10) |
| PATCH | `/products/:id/variants/:variantId/stock` | per-option stock |
| POST / DELETE | `/products/:id/variants/:variantId/images` | upload up to 3 files to one option / unlink one by `publicId` (object kept while the product or another option still uses it) |
| GET / PUT | `/home` | read / save curated home sections and slot counts |
| GET | `/reviews` | `status` (default approved), `search`, `page`, `limit` |
| PATCH | `/reviews/:id/approve`, `/reviews/:id/reject` | moderate + recalc rating |
| GET / POST | `/coupons` | list (search, page, limit) / create |
| PATCH | `/coupons/:id`, `/coupons/:id/toggle` | update / toggle active |
| GET | `/orders` | `search`, `status`, `sort`, `return=requested`, `page`, `limit` |
| GET | `/orders/:orderRef` | admin order detail (user attached) |
| PATCH | `/orders/:orderRef/status` | status ladder (`placed → shipped → out_for_delivery → delivered`, one-step undo, cancel from placed only) |
| POST | `/orders/:orderRef/return` | `{ itemIndexes, decision: "approve"|"reject" }` |

### Guards

- `authMiddleware` (`protect`) reads `Bearer`, verifies the JWT (requires
  `jti` and `tv`), rejects with `401` if the `jti` is in `RevokedToken` or `tv`
  differs from `User.tokenVersion`, re-loads the user, and rejects with `403`
  if `isBlocked`. Re-loading makes a block take effect immediately; the token
  version + denylist make logout, password change and reset take effect
  immediately too, without waiting out the 15-minute access token.
- The frontend answers `403 Account blocked` with a response interceptor in
  `api/axios.js`: it clears the session and lands on `/signin?blocked=1`, where
  the page explains the block instead of looking like a random logout.
- `adminMiddleware` (`adminOnly`) runs after `protect` and requires
  `role === "admin"`. Authentication says who you are; this says what you may
  touch.
- Refresh rotation checks the user still exists and is not blocked; a blocked
  account cannot renew. Logout revokes the presented access token and deletes
  its refresh row; password change revokes every other refresh row and bumps
  `tokenVersion`, returning a fresh access token for the current session;
  reset bumps `tokenVersion` and revokes all sessions; deleting a user removes
  their carts, tokens, payment attempts and referral rewards.

---

## 12. UI system

- Tailwind 4 through `@tailwindcss/vite`. Brand tokens live in `index.css`:
  `--color-brand: #1a44d6`, `--color-brand-dark: #12339f`, `--color-ink: #15171c`.
- Storefront pages: white or `#f4f7fd` canvas, white cards with a 1 px
  `slate-200` border, `rounded-2xl`, no heavy shadows.
- Home, Header and Footer share one content width: `max-w-[1440px]` with
  responsive side padding (narrowed from 1600 px on 8 Dec so hero banners stop
  stretching), so hero, header and footer edges line up.
- Auth screens share `AuthLayout` — a dark gradient panel on the left with a
  headline, the form on the right. The admin sign-in deliberately does **not**
  use it: it is a light staff tool, and a full-bleed black page read as a
  marketing hero.
- Layout rule: a short page fills the first screen and the footer starts exactly
  at the fold; a long page scrolls. The storefront `<main>` carries
  `min-h-[calc(100dvh-57px)] md:min-h-[calc(100dvh-105px)]`, so header heights
  leave a full-height main. A modal that would run taller than 75% of the
  viewport becomes its own page route (the admin product editor is the model);
  modals stay for confirms, pickers and one-screen forms.
- Loading uses the animated logo mark (`LogoLoader` / `RouteLoader` /
  `PageLoader`) and route-level lazy chunks keep the initial bundle small.
  `ScrollRestoration` opens new pages at top and restores position on Back /
  Forward. `ToastHost` portals toasts above modals.
- Every deliberate difference from the Figma file is recorded in
  `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` (outside this
  repo, in the course workspace) with a reason, so nothing looks accidental.

---

## 13. Decisions worth defending

| Decision | Why |
|---|---|
| Express, not Next | The module is about routing, controllers and services; a framework that generates them would hide the work being graded, and a JSON API serves both surfaces and a phone |
| Layered backend, no logic in controllers | One rule, one place — `authService.login` serves shopper and admin; `couponService.quote` serves cart, checkout and applicable |
| OTP stored in its own collection | Signup, reset and email-change codes must not collide; a unique index on `email + purpose` guarantees it |
| Password hashed before the code is sent | The plain password never touches the database or an email |
| Memory-only access tokens, rotating refresh tokens in httpOnly cookies | A stored JWT would outlive an XSS; the refresh cookie is invisible to JavaScript, `SameSite=Lax` covers CSRF for the refresh POST, rotation with reuse detection revokes every session on replay, and separate `refreshToken` / `adminRefresh` cookies let shopper and staff sessions coexist |
| Access-token role checked and user re-read on every request | Blocking bites immediately (next request 403) and renewals refuse blocked/deleted accounts; access tokens carry `jti` + `tv` so logout revokes that session at once and password change/reset revokes all others via `User.tokenVersion` + `RevokedToken` |
| Raw OAuth + hashed single-use redirect code | Two providers, one redirect; ~120 lines that can be explained line by line, and the redirect URL carries `?code=` (hashed, 2 min TTL, single use), never a JWT |
| Images via `imageStore` (R2 when configured, local fallback) | Product, avatar and review images all use one path; DB stores only `url` + `publicId` so switching to R2 needs no code change and local dev needs no cloud account |
| Sale as a price window computed on read | `utils/pricing.js` computes effective price/discount percent from `Product.discount` dates; starting or ending a sale needs no write job |
| Variants in their own collection with a default option | Options (storage/colour) need their own SKU, price, stock and images; every product has a default variant so older rows and simple products keep working; max 10 |
| Guest cart in Mongo keyed by `x-cart-session` | Survives reloads and is visible to server-side pricing/coupon checks; 7-day TTL cleans abandoned carts; merge on login is explicit and reports skipped lines |
| Unavailable lines kept in cart instead of deleted | A blocked product or out-of-stock option still shows in the cart with a reason and can be removed, rather than silently vanishing or blocking checkout invisibly |
| Server-side quote re-run inside a checkout transaction | The browser can never dictate totals; stock decrements (`stock >= qty`), coupon use rows, `usedCount` guard, order insert and cart claim commit or roll back together; double submit fails as empty cart |
| Curated home stored on products + `HomeConfig` | Owner picks and orders hero/deal/featured/bestsellers in admin; one `bulkWrite` saves the whole page so a failed save cannot leave one product in two sections |
| Reviews publish instantly with admin moderation | Keeps the demo interactive while admin can reject abusive/off-topic reviews; product rating is always recalculated from approved rows |
| Static catalogue removed | The home and listing read MongoDB through `/products`; only the `rupees` formatter survived, moved to `utils/money.js` |

---

## 14. Deliberately absent and known limits

Listed here so nobody has to guess whether something is missing or skipped.

- **Deployment / CD** — nothing is deployed and no deploy config exists. Host
  options are in `docs/CD-PROPOSAL.md`; the owner picks the host first. The
  intended shape is one origin (Express serving the built SPA) so refresh
  cookies stay same-origin.
- **Online payments** - Razorpay Checkout works only with test keys
  (`rzp_test_...`); live keys are refused until a verified webhook and
  reconciliation exist. Without keys a local simulator runs when
  `PAYMENT_SIMULATOR=true`. Refunds credit the wallet ledger, not the card.
  Delivery is free and taxes are included.
- **Wallet, referrals, loyalty** - the wallet is a rupee balance with an
  append-only `WalletTransaction` ledger. A referral reward is created
  `pending` on the first order with a positive total (paid, COD or wallet),
  released to the wallet only after delivery and the `RETURN_WINDOW_DAYS`
  return window (default 7) with no open return and positive realized value,
  cancelled if the order is cancelled/fully returned before release, and
  clawed back once via `referral_clawback` if a released order is later fully
  refunded/cancelled (the balance may go negative). `RETURN_WINDOW_DAYS` is a
  whole number of days, 0 or more, validated at boot. No loyalty points or
  abandoned-cart analytics.
- **Admin self-service account page** — rotating the seeded admin means editing
  `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` and rerunning
  `npm run seed:admin`; there is no `/admin/account` route.
- **Forgot-password enumeration protection** - unknown and known emails get
  the same `200` body (`email`, `expiresIn`); only a real account gets a code,
  and the reset mail is dispatched after the response so SMTP timing cannot
  reveal whether an account exists. A failed background send deletes the
  undelivered code so a retry is not stuck behind the 60-second cooldown.
- **Payment gateway webhooks** — Razorpay test-mode payments are verified
  server-side by signature at checkout; there is no webhook/reconciliation for
  live keys, so live keys remain refused. Change: add verified webhooks and
  reconciliation before enabling live mode.
- **Rate-limit storage** — limits use the MongoDB `RateLimitCounter` collection
  and fail closed if the store errors; `/health` is mounted before the limiter.
  `RATE_LIMIT_DISABLED=true` is honoured only when `NODE_ENV=test`.
- **Shopper review edit/delete** — a shopper gets one review per product
  (create + helpful toggle); changing it means admin moderation (reject) and no
  shopper-facing edit/delete endpoint exists.
- **Guest wishlist** — wishlist requires an account; guests see the sign-in
  prompt.
- **Support tickets** — `/support` is a static FAQ; there is no ticket or
  contact form backend.
- **Product image rights** — seeded photos are Samsung press photography for
  this learning demo only; replace them before any public or commercial
  deployment (`backend/seed-assets/products/ATTRIBUTION.md`).

### Tests and CI

- Backend: Node's built-in test runner, **352 tests** in 32 files
  (`backend/npm test`), against local `samverse_test` on replica set `rs0` -
  offline, disposable fixtures, never Atlas.
- Frontend: Vitest + jsdom + Testing Library, **362 tests** in 62 files
  (`frontend/npm test`) covering money/dates/phone/order status/offers/guest
  cart/useDialog/api auth token storage/ProductCard/colour swatch/VerifyOtp,
  plus cart, checkout, admin screens and reports; `npm run lint` and
  `npm run build` are clean.
- Browser e2e: Playwright 1.66 Chromium only, **15 tests in 6 specs** (`npm run
  e2e` from repo root): guest browse and cart, sign-in plus referral signup,
  coupon apply, COD checkout + admin order view, wallet/Razorpay payments and
  the simulated failure, wallet cancel and return refunds, admin
  dashboard/offers/reports/products/coupons. API runs on `:5100` with disposable
  `samverse_e2e`; built SPA previews on `:4173` behind the `/api` proxy.
- CI: `.github/workflows/ci.yml` runs on every push to `main` and on pull
  requests - backend job starts `mongo:8.0` as replica set `rs0` and runs the
  352 tests; frontend job runs lint + 362 Vitest tests + build; e2e job installs
  Chromium, runs `npm run e2e`, and uploads report/traces on failure. Last
  checked green on the Round 5 merge (run recorded in `PENDING.md`).

### Short-lived access tokens

| Piece | As built |
|---|---|
| Access token | 15-minute JWT, same `{ id, role }` claims, kept in memory only |
| Refresh token | 32 random bytes, only its SHA-256 stored in Mongo; one row per session, so a second device does not end the first. "Remember me" on (default) = 30-day expiry and persistent cookie; off = 1-day expiry and browser-session cookie (no `Max-Age`), preserved across rotation |
| Transport | **httpOnly SameSite=Lax cookie** (`refreshToken`, or `adminRefresh` for staff); the body of the refresh call only says which scope to read |
| Rotation | revoke and reissue run in **one MongoDB transaction**, so a crash cannot orphan the session |
| Reuse | presenting a rotated token revokes every live session for that user |
| Endpoints | `POST /user/auth/refresh`, `POST /user/auth/logout`, `POST /user/auth/oauth/exchange` |
| Axios | on 401, one shared refresh for all waiting requests, each retried once, then sign out; 15-second timeout on every call including refresh |
| Admin | separate `adminRefresh` cookie and `scope: "admin"` refresh call, memory-only admin token, `adminUser` marker in localStorage |
| OAuth | callback redirects with a hashed, single-use code (two minutes); the exchange route sets the cookie and returns only the access token |
| Revocation | logout and password reset delete rows; block and delete are re-checked when the token is rotated |

Blocked users are still re-checked on every request, so a refresh cannot revive a
blocked account.

---

## 15. Reading order if you have ten minutes

1. `backend/src/app.js` — see the five route mounts, limiter split, CORS,
   `/health` and local `/uploads` fallback.
2. `backend/src/routes/authRoutes.js` — see the middleware chain; then
   `backend/src/services/authService.js` and `otpService.js` for signup/OTP
   rules, and `tokenService.js` for refresh rotation.
3. `backend/src/services/cartService.js` → `couponService.js` →
   `orderService.js` — the money path: guest cart merge, coupon quote rules,
   transactional checkout, cancel/returns.
4. `backend/src/models/` — the 14 collections and their indexes (`Order`,
   `Product`, `Variant`, `Coupon`, `Cart`, `Review` are the important ones).
5. `frontend/src/App.jsx` — the two-router split and lazy route map.
6. `frontend/src/api/axios.js` + `api/auth.js` + `context/ShopContext.jsx` —
   how tokens renew, how blocked users are handled, and how cart/wishlist state
   drives the header.
7. `frontend/src/pages/ProductDetail.jsx`, `Cart.jsx`, `Checkout.jsx`,
   `OrderDetail.jsx` — the shopper flow end to end.
8. `frontend/src/pages/admin/AdminUsers.jsx`, `AdminProductForm.jsx`,
   `AdminOrders.jsx`, `AdminOrderDetail.jsx`, `AdminHome.jsx` — the staff tools.
9. `docs/STUDY-NOTES.md` — the spoken review answers and demo script.
