# Samverse

A Samsung-style e-commerce storefront built on the MERN stack (React SPA +
Express JSON API + MongoDB). It began as the Brototype **Module 16** exam
project - accounts, OTP email verification, Google SSO, profile and
addresses, plus an admin user console — and now has a practice build on top: a
seeded 51-product catalogue with search, facets and variants, a curated home
page, server-side cart with guest merge, wishlist, coupons, cash-on-delivery
checkout and orders, reviews, and admin tools for catalogue, inventory,
reviews, coupons, orders and the home page.

Two audiences share one codebase. Shoppers browse the storefront, create an
account with a code emailed to them, sign in with a password or with Google,
keep their profile and delivery addresses up to date, and shop end to end. Staff sign in at `/admin` and manage shoppers plus the catalogue,
inventory, reviews, coupons, orders and the home page.

## What the five exam portals map to

Module 16 covered accounts and admin user management. The shopping features
were added after it as a practice build; `docs/PROJECT-GUIDE.md` maps the whole
project.

| Portal            | What is there                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Git setup         | `main` ← `week-1` ← feature branches, squash-merged block by block; CI in `.github/workflows/ci.yml`                |
| Admin side        | `/admin/login`, `/admin/users`, `/admin/users/:id` — search, pagination, sort, block/unblock, user detail and edit; plus `/admin/categories`, `/admin/products`, `/admin/inventory`, `/admin/reviews`, `/admin/coupons`, `/admin/orders`, `/admin/returns`, `/admin/home` |
| User side         | `/` curated home, `/products` catalogue with facets and variants, signup with OTP, login, Google SSO, forgot password, profile, addresses, cart with guest merge, wishlist, coupons, COD/Razorpay/wallet checkout, wallet page, orders with cancel/returns/invoice, reviews |
| Project structure | `backend/src/{routes,controllers,services,models,middlewares,validators,utils}`                                     |
| Go live           | VS Code port forwarding — see `docs/PORT-FORWARDING.md`                                                             |

## Stack

| Layer    | Tools                                                    |
| -------- | -------------------------------------------------------- |
| Frontend | React 19, Vite 8, Tailwind 4, React Router 7, axios      |
| Backend  | Express 4, Mongoose 9, JWT, bcryptjs, nodemailer, multer, pdfkit, express-rate-limit, helmet, @aws-sdk/client-s3 (Cloudflare R2) |
| Database | MongoDB Atlas M0, `ap-south-1` (replica set, so transactions work) |
| Tests    | Node test runner + Node's `assert`, Vitest + jsdom + Testing Library, Playwright (Chromium) |

`MONGO_URI` in `backend/.env` points at the Atlas cluster; the old local
`mongodb://127.0.0.1:27017/samverse` line stays commented as a rollback. Atlas
refuses connections from an IP that is not on the project's IP Access List, so
re-add your current address whenever the ISP changes it.

## Run it

```powershell
cd backend
npm install
npm run dev            # http://localhost:5000

cd frontend
npm install
npm run dev            # http://localhost:5173
```

To bind Vite to a specific host, use the `--` separator that npm requires:
`npm run dev -- --host 127.0.0.1`. Without `--`, npm passes the address to Vite as
the project root and every page returns 404.

First run only — set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
`backend/.env`, then seed the staff account, the shopper catalogue and some rows
to page through:

```powershell
cd backend
npm run seed:admin
npm run seed:categories
npm run seed:catalog
$env:DEMO_PASSWORD="choose-one"; node src/utils/seedDemoUsers.js
```

`seedCatalog.js` loads the 51 Samsung products in
`backend/seed-assets/products/manifest.json` (18 phones, 10 tablets, 13 watches,
10 earbuds). It is idempotent:
rerunning it updates the same rows and soft-deletes seeded rows no longer in the
manifest. The image driver comes from `STORAGE_DRIVER`: `r2` (production
default; requires all five `R2_*` keys or boot fails) or `local` (dev/test
default; an explicit production opt-in that logs a warning). With buffered
storage it writes R2 URLs; locally it copies photos into
`backend/uploads/products/seed/`. Sources are recorded in
`ATTRIBUTION.md` beside the manifest; the images are Samsung's own press
photography and are for this learning demo only — replace them before any
public or commercial deployment.

For this demo the five `R2_*` keys are set and `backend` uses Cloudflare R2
bucket `samverse` through its r2.dev public URL. New uploads go to R2. Existing
local images were migrated to R2 when the bucket was set up.

Each product also carries scraped specs (display, battery, network, RAM/ROM,
camera, OS, weight, special features) from Samsung Mobile Press. The storefront
uses them for an Amazon-style left-hand facet sidebar with live counts; every
product is seeded cash-on-delivery eligible. Listing state (search, category
slug, sort, page, price, battery, facets) lives in the URL, filter sections
collapse, and the default sort is Featured (admin placement, then rating).

The home page is curated, not random: each product's `homePlacement` controls
whether it appears as the hero, in Featured Products or in Best Sellers. Change
it in the admin product editor; `GET /products/home` feeds the page.

Carts live in their own `carts` collection, not on the User document. Signed-in
users get one cart by user id; guests get a server cart keyed by an
`x-cart-session` header, merged on login, and guest carts expire after 7 days.
Checkout reserves stock conditionally and rolls back stock/coupon writes if a
later write fails.

Online payment uses Razorpay Checkout with test keys (`rzp_test_...`) set in
`RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; live keys are refused until a
verified webhook and reconciliation exist. With both keys empty, set
`PAYMENT_SIMULATOR=true` to use a local payment simulator (success, failure,
cancel); tests opt in through `NODE_ENV=test` and production returns "not
configured" rather than accepting fake payments. The order and the paid attempt
commit in one transaction only after the payment signature is verified
server-side, and a failed or cancelled payment leaves the cart and stock
untouched. A captured payment that cannot be placed is recorded as
`paid_unplaced` for support.

The wallet is a rupee balance on the User document (`walletBalance`) with an
append-only `WalletTransaction` ledger. Shoppers can pay an order total from the
wallet at checkout (shown when balance > 0 and enough to cover the total). Paid
orders (Razorpay or wallet) refund to the wallet: immediately when the customer
or an admin cancels, and after admin approval of a return. Partial settlements
credit the discounted share and the final settlement lands exactly on the order
total. Refunds never apply to COD orders.

A referral reward is not credited at signup or checkout. The first order with a
positive total (paid, COD or wallet) creates a pending `ReferralReward`; the
wallet is credited only after the order is delivered, the `RETURN_WINDOW_DAYS`
return window (default 7) has passed, no return is open, and the order still
realizes value. Cancelling or fully returning before release cancels the reward
and frees the offer slot; a full refund/cancel after release debits it back
once (the balance may go negative). Orders move `placed → shipped →
out_for_delivery → delivered` (one-step undo, cancel only from `placed`); a
return can be requested within `RETURN_WINDOW_DAYS` of delivery. Logout revokes
the presented access token immediately, and password change/reset revokes all
other sessions via `tokenVersion` + `RevokedToken`.

Backend money-path tests use Node's built-in test runner against a local
MongoDB single-node replica set (`samverse_test`, set in `tests/test.env`) and
clean up their disposable fixtures. The suite works offline and never touches
the Atlas data. One-time setup on a new machine: start the MongoDB service,
then run `rs.initiate()` once in `mongosh` (the server needs
`replication.replSetName: rs0` in `mongod.cfg`; transactions need the replica
set).

```powershell
cd backend
npm test
```

Frontend unit and component tests use Vitest with jsdom and Testing Library. They
mock the API layer, so no backend is needed:

```powershell
cd frontend
npm test
```

Browser e2e uses Playwright (Chromium only). Playwright starts its own API on
`:5100` and previews the built frontend on `:4173` behind the same `/api` proxy
production uses, so cookies stay same-origin and a dev server on `:5000` or
`:5173` is left alone. The run seeds a disposable `samverse_e2e` database on the
same local replica set; the seed refuses any database whose name does not end in
`_e2e`. One-time setup, then run from the repo root:

```powershell
npm install
npx playwright install chromium
npm run e2e
```

GitHub Actions (`.github/workflows/ci.yml`) runs the same three suites on every
push to `main` and on pull requests: backend 352 tests in 32 files on a `mongo:8.0`
replica set, frontend lint + 362 Vitest tests in 62 files + build, and the 15
e2e tests in 6 specs. Last CI run was green on the Round 5 merge (run recorded
in `PENDING.md`); the Round 6 audit fixes pass locally (backend 352/352, e2e
15/15).

`seedDemoUsers.js` rebuilds 21 filler rows (`demo1…demo21@samverse.test`) whose
password comes from `DEMO_PASSWORD` in the environment. They are filler
accounts, not demo logins. The script refuses to run without that variable.

Copy `backend/.env.example` to `backend/.env` and fill in the SMTP and OAuth keys.
Without them the app still runs: codes print in the backend terminal and the SSO
buttons report that sign-in is not configured. `RETURN_WINDOW_DAYS` (default 7,
whole number >= 0), `TRUST_PROXY` (`0` direct, `1` behind one proxy hop) and
`STORAGE_DRIVER` (`r2` or `local`, see above) are validated at boot; invalid
values stop startup.

## Demo logins

| Who   | Email                           | Password                           |
| ----- | ------------------------------- | ---------------------------------- |
| Admin | `ADMIN_EMAIL` in `backend/.env` | `ADMIN_PASSWORD` in `backend/.env` |

Shopper accounts are whatever the owner created; there is no shared demo
password.

There is no `/admin/account` page. To rotate the admin login, change the
`ADMIN_*` values in `backend/.env` and rerun `npm run seed:admin`; the script
demotes any other admin so the old login stops working.

## Documentation

For the review, read `docs/PROJECT-GUIDE.md` first, then `docs/STUDY-NOTES.md`.

| File                                                       | Read it for                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `docs/PROJECT-GUIDE.md`                                    | how the whole project is put together — architecture, data model, every flow |
| `docs/STUDY-NOTES.md`                                      | answers to give in the review and the demo script                            |
| `docs/PORT-FORWARDING.md`                                  | making the project reachable for the reviewer                                |
| `docs/CD-PROPOSAL.md`                                      | deferred deployment options and the single-origin layout (nothing deployed)  |
| `PENDING.md`                                               | backlog and closed-work log                                                  |
| `docs/AUDIT-2026-12-12.md`                                 | audit findings and fixes, with the 15 Dec status                             |
| `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` | every deliberate deviation from the Figma file (in the course workspace)     |
