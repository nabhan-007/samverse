# Samverse

A Samsung-style e-commerce storefront built as the Brototype **Module 16** exam
project. MERN stack: React on the front, Express and MongoDB behind it.

Two audiences share one codebase. Shoppers browse the storefront, create an
account with a code emailed to them, sign in with a password or with Google /
Facebook, and keep their profile and delivery addresses up to date. Staff sign in
at `/admin` and manage those accounts — search them, page through them, open one
to see and edit its details, block or unblock it, delete it.

## What the five exam portals map to

| Portal            | What is there                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Git setup         | `main` ← `week-1` ← feature branches, squash-merged block by block                                              |
| Admin side        | `/admin/login`, `/admin/users`, `/admin/users/:id` — server-side search, pagination, latest-first sort, block/unblock with confirmation, user detail with name/phone edit |
| User side         | `/` home, signup with OTP, login, Google + Facebook SSO, forgot password, profile, addresses                        |
| Project structure | `backend/src/{routes,controllers,services,models,middlewares,validators,utils}`                                     |
| Go live           | VS Code port forwarding — see `docs/PORT-FORWARDING.md`                                                             |

## Stack

| Layer    | Tools                                                    |
| -------- | -------------------------------------------------------- |
| Frontend | React 19, Vite 8, Tailwind 4, React Router 7, axios      |
| Backend  | Express 4, Mongoose 9, JWT, bcryptjs, nodemailer, multer |
| Database | MongoDB Atlas M0, `ap-south-1` (replica set, so transactions work) |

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

First run only — set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
`backend/.env`, then seed the staff account, the shopper catalogue and some rows
to page through:

```powershell
cd backend
npm run seed:admin
npm run seed:categories
npm run seed:catalog
node src/utils/seedDemoUsers.js
```

`seedCatalog.js` loads 59 Samsung products (25 phones, 13 tablets, 13 watches,
8 earbuds) from `backend/seed-assets/products/manifest.json`. It is idempotent:
rerunning it updates the same rows and soft-deletes seeded rows no longer in the
manifest. When all five `R2_*` keys are set it writes R2 URLs; otherwise it
copies photos into `backend/uploads/products/seed/`. Sources are recorded in
`ATTRIBUTION.md` beside the manifest; the images are Samsung's own press
photography and are for this learning demo only — replace them before any
public or commercial deployment.

For this demo the five `R2_*` keys are set and `backend` uses Cloudflare R2
bucket `samverse` through its r2.dev public URL. New uploads go to R2. Existing
local images were moved by `npm run migrate:r2:apply`; `npm run migrate:r2`
still runs a safe dry run.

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
`x-cart-session` header, merged on login. `src/utils/migrateCarts.js` is a
one-off for old `User.cart` rows and is safe to rerun. Checkout reserves stock
conditionally and rolls back stock/coupon writes if a later write fails.

Backend money-path tests use Node's built-in test runner against MongoDB and
clean up their disposable fixtures:

```powershell
cd backend
npm test
```

`seedDemoUsers.js` rebuilds 21 filler rows (`demo1…demo21@samverse.test`, password
`Test@1234`) so the pager has three pages at 10 rows. They are filler accounts,
not demo logins. With the four existing accounts the table totals 25.

Copy `backend/.env.example` to `backend/.env` and fill in the SMTP and OAuth keys.
Without them the app still runs: codes print in the backend terminal and the SSO
buttons report that sign-in is not configured.

## Demo logins

| Who            | Email                            | Password                          |
| -------------- | -------------------------------- | --------------------------------- |
| Admin          | `ADMIN_EMAIL` in `backend/.env`  | `ADMIN_PASSWORD` in `backend/.env` |
| Shopper        | `royjack032@gmail.com`           | `Test@1234`                       |
| Shopper (SSO)  | `teengeeks3@gmail.com`           | Google                            |

There is no `/admin/account` page. To rotate the admin login, change the
`ADMIN_*` values in `backend/.env` and rerun `npm run seed:admin`; the script
demotes any other admin so the old login stops working.

## Documentation

| File                                                       | Read it for                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `docs/PROJECT-GUIDE.md`                                    | how the whole project is put together — architecture, data model, every flow |
| `docs/STUDY-NOTES.md`                                      | answers to give in the review                                                |
| `docs/PORT-FORWARDING.md`                                  | making the project reachable for the reviewer                                |
| `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` | every deliberate deviation from the Figma file                               |
