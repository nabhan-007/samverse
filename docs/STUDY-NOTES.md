# Samverse — study notes for the review

Everything below is what the code actually does, for both the Module 16 scope
(accounts and admin user management) and the practice build around it
(catalogue, cart, checkout, orders, wishlist, coupons, reviews and the admin
tools). For the full map read `docs/PROJECT-GUIDE.md`; this file is the spoken
script.

---

## 1. The 60-second pitch

**Samverse is a Samsung-style storefront split into a React SPA and an Express
JSON API, with a layered backend, a separate admin console and 14 MongoDB
collections.**

- Frontend: React 19 + Vite + Tailwind 4, axios. The 15-minute access token
  travels in `Authorization: Bearer` but lives only in memory; a reload renews
  it from the httpOnly refresh cookie.
- Backend: Express 4. Every feature is one vertical slice:
  `route → middleware → validator → controller → service → model`.
- Database: MongoDB via Mongoose. Accounts (`users`, `addresses`, `otps`,
  `refreshtokens`, `oauthcodes`) and shopping (`categories`, `products`,
  `variants`, `carts`, `coupons`, `couponuses`, `orders`, `reviews`,
  `homeconfigs`) are separate collections.
- Two audiences: shoppers (`/`) and staff (`/admin`). The same JWT mechanism
  guards both, but admin routes additionally require `role === "admin"`.
- Money path: cart → server-side coupon quote → one transactional cash-on-
  delivery checkout → order → cancel / return review / PDF invoice. Stock,
  coupon counters, coupon-use rows and the order commit or roll back together.

Why layered: a controller only reads `req` and writes `res`; a service holds the
rules and throws `Error` objects with a `status`; a model only describes data.
That is what makes the same `authService.login` usable by both the shopper login
and the admin login, and `couponService.quote` usable by the cart, checkout and
the "applicable coupons" list.

---

## 2. One request, end to end (use this when asked "walk me through")

`POST /user/auth/register`:

1. `app.js` mounts `authRoutes` at `/user/auth`.
2. `authRoutes.js` applies `authLimiter` and `validate(validateRegister)`.
3. `validateMiddleware` calls the validator, which returns an **object keyed by
   field**. Non-empty → `400 { success:false, message:"Validation failed", errors }`.
4. `authController.register` pulls `name, email, phone, password` off `req.body`
   and calls `authService.requestSignup`.
5. The service rejects a duplicate email with `409`, hashes the password with
   bcrypt (cost 10), and hands `{ name, email, phone, passwordHash }` to
   `otpService.issue` as the **payload**.
6. `otpService` generates a 6-digit code with `crypto.randomInt`, upserts one
   `Otp` document for `email + purpose`, sets `expiresAt = now + 120s`, and calls
   the mailer.
7. The mailer sends through nodemailer over Gmail SMTP, or prints
   `[mail:dev] OTP ...` when `SMTP_HOST` is empty.
8. Response: `201 { success:true, message:"OTP sent to your email", data:{ email, expiresIn:120 } }`.
   **No token yet — the account does not exist yet.**

That last point is the one reviewers probe: registration is not "create user",
it is "reserve a pending signup". The user row is only written after the code is
proven.

The same layering carries the shopping flows: `POST /user/checkout` runs
`route → protect → controller → couponService.checkout → couponService.quote →
cart/coupon/order models`, and `POST /admin/products` runs `protect → adminOnly
→ multer → validate → controller → productService → model`.

---

## 3. File map

| Concern | File |
|---|---|
| App wiring, static `/uploads` | `backend/src/app.js` |
| Mongo + listen | `backend/src/server.js` |
| Auth routes | `backend/src/routes/authRoutes.js` |
| Auth rules | `backend/src/services/authService.js` |
| OTP issue / resend / verify | `backend/src/services/otpService.js` |
| Mail transport | `backend/src/utils/mailer.js` |
| SSO | `backend/src/services/oauthService.js`, `controllers/oauthController.js` |
| Profile / addresses | `backend/src/services/userService.js`, `controllers/userController.js` |
| Admin users list / block / delete | `backend/src/services/adminService.js`, `controllers/adminController.js` |
| Guards | `middlewares/authMiddleware.js`, `adminMiddleware.js` |
| Rate limits | `middlewares/rateLimitMiddleware.js` |
| Validation | `validators/authValidator.js`, `userValidator.js`, `categoryValidator.js`, `productValidator.js`, `couponValidator.js`, `reviewValidator.js` |
| Uploads | `middlewares/uploadMiddleware.js` (multer, memory, 2 MB, jpg/png/webp) |
| Image storage | `utils/imageStore.js` via `utils/storageDriver.js` (`STORAGE_DRIVER=r2|local`; production defaults to r2 and requires all five `R2_*` keys, explicit `local` logs a warning) |
| Catalogue listing / facets / detail | `services/catalogService.js`, `controllers/catalogController.js`, `routes/catalogRoutes.js` |
| Home curation | `services/homeService.js`, `controllers/homeController.js`, `models/homeConfigModel.js` |
| Categories | `services/categoryService.js`, `pages/admin/AdminCategories.jsx` |
| Products and variants | `services/productService.js`, `variantService.js`, `models/productModel.js`, `variantModel.js`, `pages/admin/AdminProductForm.jsx` |
| Cart and wishlist | `services/cartService.js`, `controllers/cartController.js`, `controllers/guestCartController.js`, `routes/guestCartRoutes.js`, `pages/Cart.jsx`, `Wishlist.jsx`, `frontend/src/utils/guestCart.js`, `context/ShopContext.jsx` |
| Coupons and checkout | `services/couponService.js`, `controllers/couponController.js`, `pages/Coupons.jsx`, `Checkout.jsx` |
| Orders, cancel, returns, invoice | `services/orderService.js`, `models/orderModel.js`, `utils/invoice.js`, `pages/Orders.jsx`, `OrderDetail.jsx`, `OrderSuccess.jsx` |
| Reviews | `services/reviewService.js`, `models/reviewModel.js`, `components/Reviews.jsx` |
| Admin catalogue / inventory / orders / home | `pages/admin/AdminProducts.jsx`, `AdminInventory.jsx`, `AdminOrders.jsx`, `AdminOrderDetail.jsx`, `AdminHome.jsx` |
| Storefront shell | `frontend/src/App.jsx` → `Storefront` |
| Profile display / edit | `pages/Profile.jsx` (display), `pages/EditProfile.jsx` (edit) |
| Admin shell | `frontend/src/App.jsx` → `Admin`, `components/admin/AdminShell.jsx` |
| Admin user detail | `pages/admin/AdminUserDetail.jsx` |
| Token storage | `frontend/src/api/auth.js` (shopper), `api/admin.js` (staff) — memory token + non-secret localStorage marker; refresh token in httpOnly cookie |
| API client | `frontend/src/api/axios.js` (single-flight refresh, 15 s timeout), `api/cart.js` |
| Tests / CI | `backend/tests/`, `frontend/src/**/*.test.*`, `e2e/`, `.github/workflows/ci.yml` |

---

## 4. Flows you will be asked to demo

### 4.1 Signup with OTP

`/signup` → `POST /user/auth/register` → `/verify-otp` → `POST /user/auth/verifyotp`
→ access token kept in memory, refresh cookie set → `/`.

- `verifySignup` calls `otpService.verify`, which checks in this order:
  **exists → expired → too many attempts → wrong code → correct**.
- Wrong code increments `attempts` and returns `400 Invalid code. N attempts left.`
- Correct code **deletes the OTP document**, then creates the user with
  `emailVerified: true`, then returns `{ token, user }` and sets the httpOnly
  `refreshToken` cookie.
- `resendotp` re-issues keeping the same payload, so a user who waits too long
  does not have to retype their details.
- Limits: 120s TTL, 5 attempts, one document per `email + purpose` (unique index).

Why store the payload in the OTP document: the password is already hashed before
the code is sent, so the plain password never touches the database or the mail.

### 4.2 Login

`POST /user/auth/login` → `authService.login`.

- Missing user and wrong password return the **same** `401 Invalid email or
  password` so the response cannot be used to discover registered emails.
- Blocked account → `403 Account blocked. Contact support.`
- Success → `{ token, user:{ id, name, email, role } }` plus the httpOnly
  refresh cookie.
- Access JWT payload is `{ id, role, jti, tv }`, signed with `JWT_SECRET`,
  expires in **15 minutes**. `protect` requires both `jti` and `tv`, rejects a
  `jti` listed in `RevokedToken`, and requires `tv === user.tokenVersion`.
  Logout revokes only that access token's `jti`; password change and reset bump
  `tokenVersion`, invalidating every older access token. The refresh token is
  30 days, stored only as a SHA-256 hash, and rotates on every use.

### 4.3 Forgot password

`/forgot-password` → `POST /user/auth/forgotpassword` (issues `purpose:"reset"`)
→ `/reset-password` → `POST /user/auth/newpassword`.

- Unknown and known emails get the same `200` body (`email`, `expiresIn`);
  only a real account gets a code, and the reset mail is dispatched after the
  response so SMTP timing cannot reveal whether an account exists. A failed
  background send deletes the undelivered code so a retry is not stuck behind
  the 60-second cooldown.
- The reset step verifies the code, then re-hashes and saves the new password.
- To show the password fields only after the code is good, the page first calls
  `POST /user/auth/verify-reset-code`. It runs the same check with
  `otpService.verify({ consume: false })`, so the code survives until the password
  is actually written. The second submit re-checks the code before deleting it.
- Reusing the same code → `400 No active code. Request a new one.`
- Changing the password bumps `tokenVersion` and revokes every other refresh
  session, then returns a fresh access token for the current session. Password
  reset bumps `tokenVersion` and revokes every session.

### 4.4 Profile

- `GET /user/profile` returns `{ id, name, email, phone, role, avatar, provider,
  emailVerified, createdAt }` — never `passwordHash`.
- **Two pages, as the module asks.** `/profile` displays (avatar, name, phone,
  email, addresses). `/profile/edit` edits (name + phone with Save/Cancel, the
  email-change flow, the password form). The display page links to the edit page;
  Cancel goes back without saving.
- Avatar: `POST /user/profile/avatar` with `multipart/form-data`. Multer keeps the
  file in memory; `utils/imageStore.js` saves it to the driver chosen by
  `STORAGE_DRIVER` (see `utils/storageDriver.js`): `r2` needs all five `R2_*`
  keys or boot fails, `local` writes to `backend/uploads/products` served at
  `/uploads/products` (production defaults to `r2`; explicit `local` logs a
  warning). The previous image is deleted after a successful save. Limit 2 MB,
  jpg/png/webp.
- Provider photos: SSO copies the provider's photo into `avatar.url` only when
  the account has none, so an upload always wins; `Avatar.jsx` falls back to
  initials when the image stops loading.
- Change password: current password must match, and SSO accounts are refused
  (`Your account signs in with google`).
- Change email: `POST /user/email-change` issues `purpose:"email-change"` whose
  payload holds `userId`; `POST /user/email-change/verify` checks the code, then
  checks the code belongs to **this** user, then checks the address is free.

### 4.5 Addresses

`GET/POST /user/addresses`, `PUT/DELETE /user/addresses/:id`.

- Every query is scoped by `userId`, so one user can never touch another's row.
- Exactly one default: creating the first address forces `isDefault`, setting a
  new default unsets the rest, and deleting the default promotes the newest
  remaining address.
- Delete is a two-step confirm in the UI (`Delete` → `Confirm delete` / `Keep`).
- The PIN field has an optional **Verify** button: `GET /user/pincode/:pin` asks
  India Post (`api.postalpincode.in`) for the district and state, and fills the
  city when it is empty. It is advisory — a failed lookup returns `502` and never
  blocks saving an address; six digits are still enforced on save.

### 4.6 SSO (Google)

`GET /user/auth/google` → 302 to Google → `GET /user/auth/google/callback`.
Google requires a profile id and a verified email (`email_verified: true`);
blocked admins and local-password accounts are refused. A safe relative `next`
path is stored in an httpOnly `oauth_next` cookie for the round trip and passed
through to `/auth/callback?next=...`; unsafe values (`//host`, backslash,
`/admin`, absolute URLs) are dropped on the server.

- A random `state` is stored in an **httpOnly SameSite=Lax cookie** and compared
  on return. Mismatch → redirect to `/auth/callback?error=Sign-in expired`.
- The code is exchanged for an access token, the profile is fetched, then:
  match by `provider + providerId` → else match by email (link the provider) →
  else create the user with a random password hash and `emailVerified: true`.
- The API stores a **hashed, single-use code** (two minutes) and redirects to
  `${FRONTEND_URL}/auth/callback?code=…`, never with a token. `AuthCallback.jsx`
  posts the code to `/user/auth/oauth/exchange`, receives the access token
  (memory only), the response sets the refresh cookie, the profile is loaded,
  the guest cart is merged, and the shopper lands on the next page.
- No keys configured → `503 google sign-in is not configured yet`.

### 4.7 Admin user management

- `POST /admin/auth/login` reuses `authService.login`, then rejects non-admins
  with `403 Admin access only`. Staff sign-in uses the separate `adminRefresh`
  cookie and a memory-only admin token; a shopper session and a staff session
  can coexist.
- `GET /admin/users?search=&page=&limit=&sort=` — search is **server side** with
  a regex escaped by `escapeRx`, so `.*` or `(` cannot crash or widen the query.
- Default sort is `createdAt: -1` (latest first). `page`/`limit` become
  `skip`/`limit`; the response carries `pagination:{ page, limit, total, totalPages }`.
- `PATCH /admin/users/:id/block|unblock` flips `isBlocked`.
- `GET /admin/users/:id` returns one user plus their addresses; clicking a table
  row opens `/admin/users/:id` in the SPA.
- `PATCH /admin/users/:id` edits **name and phone** only, reusing
  `validateProfileUpdate` + `normalizePhone`. Email is not editable by staff —
  it stays behind the user's OTP proof of ownership.
- `DELETE /admin/users/:id` removes the user, their addresses, cart, refresh
  tokens and uploaded photo; it refuses with `409` if the shopper has orders.
  Only `role:"user"` rows are touchable, so an admin id answers `404`.
- The frontend debounces typing by 350ms, resets to page 1 on a new search,
  offers a clear (✕) button, confirms block/unblock in a dialog, and shows the
  compact pager above the table — 10 / 25 / 50 rows per page, a `1–10 of N`
  range and chevrons — with plain Previous / Next buttons at the bottom.
- Admins cannot change their email or password in-app. The account comes from
  `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`
  (`npm run seed:admin`), and that script demotes every other admin so a changed
  address revokes the old one.
- An SSO account starts with `phone: null`; the profile shows "No phone added"
  and Edit Profile accepts an empty phone. Local signup still requires one.

The other admin screens (catalogue, inventory, reviews, coupons, orders, home)
are in 4.11, 4.13 and 4.14.

### 4.8 Catalogue, facets and product detail

- `GET /products` returns `{ products, categories, facets, pagination }`. All
  listing state is in the URL: `search`, `category` slug, `sort`, `page`,
  `minPrice`/`maxPrice`, `batteryMin`, `cod`, and facet groups (`displayType`,
  `refreshRate`, `ram`, `storage`, `connectivity`, `special`).
- Search is server-side escaped-regex on product name. Facet counts are computed
  inside MongoDB aggregations over the base filter, with the current facet
  skipped, so only counts travel back.
- Default sort is **Featured**: admin placement (`deal`, `featured`, `hero`,
  `bestseller`), then rating, then newest. Other options are latest, price
  low→high, price high→low, name A→Z, name Z→A.
- Pagination is 12 per page by default, capped at 50. Inactive categories and
  unlisted/blocked products are excluded from shopper queries.
- `GET /products/:id` returns `{ product, related }` (four newest active
  products in the same category). Deleted or missing → `404`; unlisted or
  blocked category → `409 PRODUCT_UNAVAILABLE`, shown as a toast with a redirect
  to `/products`; a merged duplicate follows `mergedInto` to its active parent.
- The detail page shows the gallery (the selected option's images when it has
  any, else the product gallery), variant selector (storage/colour with a swatch
  when the hex is set, default option, disabled sold-out option, per-option
  stock), price/MRP and discount, stock notice, highlights, grouped specs, live
  coupon offers applicable to the product, wishlist toggle, related products,
  Recently Viewed, **Buy now** / **Add to cart**, and reviews.
- Variants live in their own collection: each has a unique SKU, attributes
  (storage, colour, optional `colourHex`), price, MRP, stock, up to ten images
  and `isDefault`. Every product gets a default variant, up to 10 options are
  allowed, and `variantService.syncProduct` keeps the product's total stock in
  sync from its active options. An option with an empty image list stores and
  shows the product images.
- A **sale is a window, not a stored price**: `utils/pricing.js` computes the
  effective price and discount percent on every read from `Product.discount`
  (`percent`/`flat` + optional start/end), so a sale starts and ends without a
  write job.
- The home page is curated, not random: `GET /products/home` serves hero (one),
  category tiles, Deal of the Day (one, hidden when expired), Featured, Best
  Sellers, and the page adds Recently Viewed from localStorage. Products carry
  `homePlacement` + `homeRank`; `HomeConfig` stores featured/bestseller slot
  counts (1–12, default 4). Both are changed at `/admin/home`, never in code.
- The seed (`npm run seed:catalog`) loads 51 Samsung products (18 phones, 10
  tablets, 13 watches, 10 earbuds) from the manifest, idempotently; photos go to
  R2 when configured, otherwise `backend/uploads/products/seed/`.

### 4.9 Cart and guest cart merge

- **Signed-in**: one `Cart` document keyed by `user`. `GET/POST/PATCH/DELETE
  /user/cart…` adds by product + optional variant, updates quantity, removes a
  line, and returns `{ items, count, subtotal, couponCodes, addressId }`. Each
  line reports `available`, `stock`, `status`, `variantLabel` and `lineTotal`;
  unavailable lines stay visible and block checkout.
- **Guest**: `frontend/src/utils/guestCart.js` keeps a random `cartSessionId` in
  localStorage and calls `GET/POST/PATCH/DELETE /cart…` with an
  `x-cart-session` header. The server stores the guest cart by `sessionId` and
  pushes `expiresAt` out 7 days on every write; a TTL index removes abandoned
  carts. No cart items live in localStorage, only the session id.
- **Merge on login**: every successful sign-in path calls `mergeGuestCart()`. It
  reads the guest cart, posts `{ items, sessionId }` to `POST /user/cart/merge`,
  and deletes the guest server cart. The server adds each item (up to 20),
  respects stock/quantity caps, and returns a `skipped` list with reasons. A
  rejected line whose product/variant still exists is restored into the user's
  cart as an unavailable line so it is not silently lost; a deleted product or
  invalid variant id is dropped.
- **Quantity rule**: a whole number ≥ 0; 0 removes the line; non-zero is capped
  at `min(stock, 10)` with a clear 400 message. Cart operations never change
  stock — only checkout decrements it.
- Adding a product to the cart removes it from the wishlist.
- The page has item rows with a stepper, remove, unavailable notice, coupon code
  form + **View applicable coupons** modal (applicable offers first with
  computed saving and one-tap apply, ineligible offers with reasons), summary,
  **Proceed to checkout**, or **Sign in to checkout** for guests.

### 4.10 Wishlist

`users.wishlist` stores product ids. `GET /user/wishlist` returns active items
with image, price, MRP and stock; `POST /user/wishlist/:id` toggles save;
`DELETE /user/wishlist/:id` removes. Product cards and the detail page show a
heart state from `ShopContext`. `/wishlist` lists saved products with **Move to
cart** (adds to cart then removes from wishlist, refusing when out of stock) and
Remove. Guests are prompted to sign in; the page is account-only.

### 4.11 Coupons

- `GET /products/coupons` is the public list of live coupons (active, not
  expired) for the `/coupons` page: copy a code, see min cart, expiry and scope.
  Product detail reads the same list and filters it with `utils/offers.js`.
- `POST /user/coupons/quote { codes, addressId }` re-checks up to 5 codes
  against the shopper's cart and selected address (or default/latest address).
  `couponService.checkCoupon` enforces active state, expiry, `minCartValue`,
  `maxUses` (`usedCount`), `maxUsesPerUser` (counted from `CouponUse` rows), one
  coupon per `stackGroup` (`catalog` / `payment` / `category`), city/state
  eligibility, and scope (`all`, category ids, or product ids) computed on
  eligible line totals.
- Percent discounts honour `maxDiscount`; discounts are rounded, cannot exceed
  the eligible base, and total discount is capped at subtotal. The quote returns
  `applied`, `rejected` with reasons, and totals. Checkout never trusts
  client-side numbers.
- `POST /user/coupons/applicable { addressId }` evaluates every live coupon
  against the cart/address and returns applicable (sorted by discount) plus
  ineligible with reasons.
- Admin CRUD lives at `/admin/coupons`; removing or toggling a coupon takes
  effect on the next quote. A **fully cancelled** order releases its `CouponUse`
  rows and `usedCount` increments in the same transaction; partial cancellations
  keep the discount they were placed with.

### 4.12 Checkout, orders, cancel, returns and invoice

1. **Checkout** (`/checkout`, requires sign-in): three collapsible steps —
   **Delivery address** (pick or add/edit saved addresses; address changes
   re-quote coupons because city/state rules depend on it), **Payment** (Cash on
   delivery is the only method; no online payment is taken, delivery is free,
   taxes included), **Review & place order** (items, coupon input/applicable
   chips, totals, place-order disabled if any line is unavailable).
   `POST /user/checkout { codes, addressId, paymentMethod: "cod" }`.
2. **Server checkout** (`couponService.checkout`): reruns `quote` first, then
   opens one MongoDB session with `withTransaction`:
   - claims the quoted cart lines by `_id` with `$pull` (a double submit finds
     nothing left and fails `400 Your cart is empty`; lines added in another tab
     after the quote stay in the cart) and stores the chosen coupon codes and
     address on the cart;
   - decrements variant stock (if present) and product stock with exact
     conditional updates `{ stock: { $gte: quantity } }` — if either is short,
     the whole transaction throws and rolls back;
   - inserts `CouponUse` rows, increments each coupon's `usedCount` guarded by
     `usedCount < maxUses` (rejecting if the cap was raced), and creates the
     `Order` with `status: "placed"`, `paymentMethod: "cod"` and status history;
   - all writes commit or roll back together. This needs a replica set (Atlas in
     dev; local `rs0` in tests/CI).
   - returns `{ orderRef, ...quote }`; `orderRef` is
     `SV-<timestamp>-<hex>`. The SPA shows `/order-success/:orderRef` with the
     reference, payment method, address and total.
3. **My orders** (`/orders`): `GET /user/orders?search=&page=&limit=` is always
   filtered by `user: req.user.id`; search matches the order reference
   (`escapeRx`), latest first, pagination default 10 per page (max 50).
4. **Order detail** (`/orders/:orderRef`): scoped by user (another user's
   reference answers `404`). Shows the timeline from status history, item
   snapshots (images, variant label, price, quantity, per-item status), address
   snapshot, discounts, subtotal, total, and actions:
   - **Cancel** - allowed while the order is `placed` only.
     `POST /user/orders/:orderRef/cancel { itemIndexes, reason }` cancels
     selected items or all (empty indexes = all); each line is cancelled once,
     stock is restored once guarded by `stockRestored`, and if every item is
     cancelled the order becomes `cancelled` with `cancelledAt`, a status history
     entry and coupon usage released. Cancel is transactional and cancels any
     pending referral reward for the order.
   - **Return** - allowed only after the order is `delivered` and within
     `RETURN_WINDOW_DAYS` (default 7) of `deliveredAt`; older requests fail
     `409` with `order.returnWindowClosed`. `POST /user/orders/:orderRef/return
     { itemIndexes, reason }` requires a reason of at least 10 characters;
     active items move to `return_requested` with `returnStatus: "requested"`.
     Returns do not restock yet. An admin decides via
     `POST /admin/orders/:orderRef/return` with
     `{ itemIndexes, decision: "approve"|"reject" }`: approve marks `returned`
     and restocks once (`stockRestored`), reject returns the line to `active`
     with `returnStatus: "rejected"`. If all lines are returned the order status
     becomes `returned` with history. An open return holds a pending referral
     reward; full return cancels it, partial return keeps it when the order
     still realizes value.
   - **Invoice** — `GET /user/orders/:orderRef/invoice` returns a PDF built
     server-side with pdfkit (`utils/invoice.js`); cancelled/returned line
     amounts are struck through. Download is account-scoped.
5. **Admin order flow**: `GET /admin/orders` lists every order (user name/email
   attached; deleted users show "Deleted account") with search by order ref or
   customer email, status/sort/returns filters and pagination. The sort options
   are `date_desc` (default), `date_asc`, `total_desc`, `total_asc`;
   `?return=requested` opens the returns queue.
   `PATCH /admin/orders/:orderRef/status` enforces the ladder
   `placed → shipped → out_for_delivery → delivered` plus a one-step undo
   (`shipped → placed`, `out_for_delivery → shipped`,
   `delivered → out_for_delivery`); admin can cancel from `placed` only
   (restocks all active lines and releases coupons). `delivered` stamps
   `deliveredAt` and schedules a pending referral reward for
   `deliveredAt + RETURN_WINDOW_DAYS`; undoing delivery clears both. `returned`
   is reachable only through return review.

Checkout accepts COD, Razorpay Checkout (test keys only; live keys are refused
until a verified webhook exists) or the wallet balance. Without Razorpay keys a
local simulator runs when `PAYMENT_SIMULATOR=true`. Paid orders refund to the
append-only wallet ledger (`WalletTransaction`); COD orders never move money.
Delivery is free and taxes are included in the demo.

Wallet and referral rewards: `GET /user/wallet` returns the balance, ledger and
`pendingReferralTotal` / `pendingReferrals[]`. The first order with `total > 0`
(paid, COD or wallet) creates a pending `ReferralReward` and clears
`User.referralOffer` without touching the wallet. Delivery sets `releaseAt`,
and `releaseDueReferralRewards` (hourly plus lazy on wallet summary/checkout)
credits the reward once when the order is delivered, the window has passed, no
return is open, and the order still has an active line with `netRealized > 0`.
Cancelling/full return before release cancels the reward and frees the offer
slot; a later full refund/cancel after release adds one
`referral_clawback` debit (balance may go negative). The per-user coupon
concurrency race is closed inside the checkout transaction: the `Coupon`
increment conflicts with a parallel checkout, which retries and sees the
committed `CouponUse` row.

### 4.13 Reviews

`components/Reviews.jsx` on the product detail page.

- `GET /products/:id/reviews` returns approved reviews newest first (limit 50),
  a 1–5 star distribution, each review's author name/avatar, images, helpful
  count/state, `verifiedBuyer` (true when that shopper has an order containing
  the product), plus whether the current user marked it helpful.
- Signed-in shoppers submit `POST /user/reviews/:id` (`multipart/form-data`
  allowed): 1–5 rating, optional title, required body, up to 3 image files (each
  ≤ 2 MB, jpg/png/webp, saved through `imageStore`). One review per shopper per
  product (`409 You have already reviewed this product`). New reviews are
  published immediately as `approved`, and the product's `rating.average` /
  `rating.count` are recalculated from approved reviews.
- `POST /user/reviews/:reviewId/helpful` toggles the caller's helpful vote; a
  shopper cannot mark their own review helpful (`400`). The list updates in
  place.
- Admin `GET /admin/reviews?status=&search=&page=&limit=` defaults to
  `approved` and can view `pending`, `rejected`, `all`; search matches title,
  body, shopper name and product name with escaped regex. Approve/reject
  (`PATCH /admin/reviews/:id/approve|reject`) recalculates the product rating so
  rejected reviews stop counting.

### 4.14 Admin catalogue, inventory and home

- **Categories**: list with active product counts, create (unique name/slug),
  rename, block/unblock (`unlisted` hides products and the category from
  shoppers), soft delete (moves products to `Uncategorized`) and restore. The
  system `Uncategorized` row cannot be blocked, renamed or deleted.
- **Products**: list supports search, status view (`active` / `deleted`),
  category filter and stock filter (`low` = 1–5, `out` = 0, `in` > 0), with a
  low-stock callout and active deal list. `AdminProductForm` is a full page (not
  a modal) using `react-hook-form` with server-mirrored validation; fields cover
  name/slug/category/description/brand, 3–10 images (through `imageStore`),
  MRP/price/stock, highlights, specs, COD eligibility, automatic sale
  (percent/flat + window), home placement/deal end, and up to 10 variants (SKU,
  storage, colour + hex, price, stock, images, default flag). An option row can
  tick product images or upload its own, up to ten. Status toggle switches
  active/unlisted; delete is soft (hidden, restorable). Editing applies shared
  product fields to variants; the product-level stock endpoint refuses when a
  product has multiple active variants and points to option stock instead.
- **Inventory**: `/admin/inventory` lists active products with stock states,
  supports all/low (≤5)/out filters, and saves product or per-option stock
  inline via `PATCH /admin/products/:id/stock` or
  `PATCH /admin/products/:id/variants/:variantId/stock`. The product total stays
  synced from its options.
- **Home**: `GET /admin/home` returns active products grouped by section plus
  slot limits; `PUT` saves the whole layout in one `bulkWrite` (assigns placement
  + rank, clears products that left the page in the same operation) and updates
  `HomeConfig` featured/bestseller counts (1–12).
- **Reviews and coupons** are covered in 4.13 and 4.11.

---

## 5. Security answers (short, and true)

| Question | Answer |
|---|---|
| Why bcrypt, not SHA? | bcrypt is deliberately slow and salted per hash; SHA is fast and unsalted. Cost 10 here. |
| Where is the token stored? | The 15-minute access token lives only in memory and is renewed from the 30-day refresh token in an **httpOnly SameSite=Lax cookie**, so page scripts never see it; rotation with reuse detection revokes every session if a rotated cookie is replayed. |
| Why is the blocked check inside `protect`? | A blocked user must lose access **immediately**, even with a token still valid for 15 minutes. So `protect` re-reads the user and returns 403 if `isBlocked`. The same check compares the token's `tv` with `User.tokenVersion` and looks up `jti` in `RevokedToken`, so logout/password change/reset also bite immediately. |
| Why does `adminOnly` exist separately? | Authentication ≠ authorisation. `protect` says who you are; `adminOnly` says you may touch `/admin`. |
| Where does the admin change email/password? | Nowhere — there is no self-service page. Edit `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env` and run `npm run seed:admin`; it demotes every other admin, so the old login loses access. |
| Can an admin edit a user? | Yes — `/admin/users/:id`. `PATCH` accepts **name and phone only**, using the same validator and phone normaliser as the shopper profile. Email stays user-owned because it needs the OTP proof. |
| Can an OTP be brute forced? | 6 digits, 5 attempts, then the document is dead and a new code must be requested. 120s TTL. |
| What stops another user reading my address or order? | Every address and order query includes `userId: req.user.id`. There is no "get by id alone" endpoint; another user's order reference answers 404. |
| SSO CSRF? | The `state` cookie. Without it an attacker could feed their own code into your callback. |
| What rate limits exist? | Credential and OTP endpoints share `authLimiter` at **50 requests / 15 min / IP** (including admin login). Non-GET requests under `/user` and `/cart` share `generalLimiter` at **300 / 15 min / IP**; GET/HEAD/OPTIONS pass. Catalog reads use `readLimiter` at **600 / 15 min / IP**; quote/checkout/payment-start use `moneyLimiter` at **60 / 15 min per shopper** (IP fallback). Counters live in a Mongo collection with a TTL index, so limits survive restarts and are shared across instances; they are bypassed only when `NODE_ENV=test` and `RATE_LIMIT_DISABLED=true` are both set (test env files only). |
| How is checkout trusted? | The server reruns the coupon quote inside one MongoDB transaction, decrements stock with `stock >= quantity` conditions, guards `maxUses` on the counter, and claims only the quoted cart lines. The browser never supplies totals. |
| How are images stored? | One `imageStore` path for product, avatar and review images, with the driver chosen by `STORAGE_DRIVER` (`utils/storageDriver.js`): `r2` needs all five `R2_*` keys or boot fails; `local` writes to `backend/uploads/products` served at `/uploads/products`. Production defaults to `r2`; explicit `local` is allowed with a startup warning. The DB stores `url` + `publicId`. |
| Anything not handled? | CD is deferred (`docs/CD-PROPOSAL.md`); online payments run only with Razorpay test keys (live keys refused until webhooks exist) and refunds go to the wallet ledger, not back to the card; the report `netRealized` cap absorbs ad-hoc refunds below the settled share. Access-token revocation and per-user coupon concurrency are enforced. Full list in `docs/PROJECT-GUIDE.md` §14. |

---

## 6. Demo script (10 minutes)

1. `/signup` — type a bad phone, show inline errors; fix it; submit.
2. Open Gmail, read the code, type it in `/verify-otp`; show the countdown;
   let it expire once and use **Resend code**.
3. Land on `/` with your name in the header.
4. `/profile` — change the photo, add an address, set it default, delete it and
   cancel the confirm. Then **Edit Profile** → change the name → Save → back on
   the display page. Show Cancel discarding a change.
5. On the edit page, change password, then sign out and sign in with the new one.
6. `/forgot-password` — full reset.
7. Sign in with Google (landing back on `?next=` if present), then sign out and sign in with your password.
8. `/admin/login` → the user list. Search `gmail` → matching rows; clear it with
   the ✕. Open the rows-per-page selector (10 / 25 / 50). Click a row → detail
   page → change the phone → save.
9. Block `royjack032` from the table → confirm → try that sign-in on the
   storefront: `403 Account blocked` → return and unblock.
10. Open VS Code Ports, show the public URL, load the app on your phone.

Each admin table defaults to 10 rows per page; the selector offers 10 / 25 / 50.
If the filler rows are ever deleted, `node src/utils/seedDemoUsers.js` rebuilds
the 21 of them.

### If they ask to see the shop (5 minutes)

1. `/` — hero, Deal of the Day countdown, Featured, Best Sellers; mention the
   admin Home page controls all of it.
2. `/products` — search, category, a facet, a price filter, sort; show the URL
   carrying the state and that Back restores it.
3. Open a product — switch a variant, show per-option stock, the spec table,
   applicable coupon offers and reviews; add to cart as a guest.
4. `/cart` — change quantity, show the guest cart; sign in and show the merge.
5. Apply a coupon, go to `/checkout`, pick an address, place a COD order.
6. `/orders/:orderRef` — download the invoice, cancel one line.
7. `/admin/orders` — find the order by reference, advance its status; show the
   returns queue after a delivered order requests a return.

---

## 7. Questions a reviewer is likely to ask

1. **Why does register not return a token?** The account does not exist until the
   email is proven; the token is issued by `verifyotp`.
2. **Where is the OTP stored, and why there?** A separate `otps` collection keyed
   by `email + purpose`, so a signup, a reset and an email change never collide.
3. **What happens if two tabs request a code?** The unique index means the second
   upsert overwrites the first; only the newest code works.
4. **Why a service layer?** `authService.login` serves both shopper and admin
   login; `couponService.quote` serves the cart, checkout and applicable list.
   The rule lives in one place.
5. **How does search stay safe?** `escapeRx` escapes regex metacharacters before
   building `new RegExp`.
6. **How is pagination done?** `skip((page-1)*limit).limit(limit)` plus
   `countDocuments` for `totalPages` — server side, so the browser never holds
   the whole table.
7. **What happens when you block someone mid-session?** Their next request hits
   `protect`, which sees `isBlocked` and returns 403.
8. **Why is the admin console a separate shell?** Different navigation and no
   storefront chrome; `/admin/*` is routed before the storefront branch.
9. **What did you change from the Figma?** Point at
   `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` sections E1, E9 and
   E10: cart icon, wider search, gradient hero, invented mobile
   layout, screens Figma never had, and the profile blocks that M16 scope
   excludes.
10. **What is not finished?** CD: no host picked yet (`docs/CD-PROPOSAL.md`).
    CI is in place and green: 342 backend tests, 362 Vitest frontend tests and a
    Playwright e2e suite (15 tests in 6 specs) in GitHub Actions. Cart, checkout, orders,
    catalog and coupons were added after M16 as a practice build.
11. **How does a guest cart survive sign-in, and what happens to lines that
    cannot merge?** The guest cart is a server document keyed by the
    `x-cart-session` id from localStorage, with a 7-day TTL. Every sign-in path
    posts it to `/user/cart/merge` (up to 20 lines), then deletes the guest cart.
    Rejected lines whose product or variant still exists are restored as
    unavailable lines with a reason in `skipped`; a deleted product or bad
    variant id is dropped.
12. **Why a separate variants collection?** Each option needs its own SKU,
    price, stock, colour (with an optional hex for the storefront swatch) and
    images. Every product gets a default variant so simple products and older
    rows keep working, up to 10 options are allowed, and the product's total
    stock is synced from its active variants.
13. **What prevents overselling or wrong totals at checkout?** The server reruns
    the quote, then inside one transaction claims the quoted cart lines by id,
    decrements variant/product stock only when `stock >= quantity`, inserts
    `CouponUse`, guards `usedCount < maxUses`, and creates the order. Any failed
    write rolls everything back; a double submit finds an empty cart.
14. **How do coupons stack, and what stops abuse?** At most 5 codes per quote,
    one per `stackGroup`; eligibility checks active state, expiry, minimum cart,
    `maxUses`, per-user use rows, city/state and scope. Totals are capped at the
    eligible base and subtotal. A full cancellation releases the coupon use rows
    and decrements `usedCount` inside the cancel transaction.
15. **What happens when a product is unlisted or deleted?** Shopper listing and
    home queries exclude it. A deleted product detail is `404`; an unlisted one
    or one in a blocked category is `409 PRODUCT_UNAVAILABLE` and renders the
    Not Available page. A cart line stays visible as unavailable and blocks
    checkout; admin soft-delete is restorable, and a merged duplicate follows
    `mergedInto` to its parent.
16. **How does the home page stay curated and admin-editable?** Each product has
    `homePlacement` + `homeRank`; `HomeConfig` stores featured/bestseller slot
    counts. `/admin/home` saves the whole layout in one `bulkWrite` and updates
    the counts. The deal hides itself when `dealEndsAt` has passed.
17. **Are reviews moderated before they appear?** New reviews publish as
    `approved` immediately so the demo stays interactive; admin can approve or
    reject from `/admin/reviews`, and the product's cached rating is recomputed
    from approved reviews only. One review per shopper per product; a
    `verifiedBuyer` flag comes from orders containing that product.

---

## 8. Numbers worth remembering

| Thing | Value |
|---|---|
| OTP length / TTL / attempts | 6 digits / 120s / 5 |
| JWT lifetime | access token 15 minutes; refresh token 30 days, rotating |
| bcrypt cost | 10 |
| Password rule | 8+ chars, upper, lower, digit |
| Phone rule | 10 digits starting 6-9, with or without `+91`; stored as `+91XXXXXXXXXX` |
| PIN rule | 6 digits |
| Avatar / review image limit | 2MB each, jpg/png/webp; reviews up to 3 images |
| Admin page size | 10 rows by default; selector 10 / 25 / 50 |
| Search debounce | 350ms |
| Catalogue page size | 12 by default, max 50 |
| Product images / variants | 3–10 images; up to 10 variants |
| Guest cart TTL | 7 days after the last write |
| Cart line quantity cap | `min(stock, 10)` |
| Guest merge cap | 20 lines per merge |
| Coupon codes per quote | 5 |
| Return reason minimum | 10 characters |
| Rate limits | auth 50 / 15 min / IP; general writes 300 / 15 min / IP; catalog reads 600 / 15 min / IP; quote/checkout/payment-start 60 / 15 min per shopper (IP fallback) |
| Home slots | hero 1, deal 1, featured 1-12 (default 4), bestseller 1-12 (default 4) |
| Tests | backend 342 in 32 files, frontend 362 in 62 files, e2e 15 in 6 specs |
| Brand blue / footer / mark | `#1a44d6` / `#15171c` / `#0055FF` |
