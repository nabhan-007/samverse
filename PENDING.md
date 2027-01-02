# Samverse — Pending

Project backlog. Global agent tasks stay in `~/.config/opencode/AGENTS.md`;
anything about Samverse lives here.

Updated 2 Jan 2027.

Status 31 Dec: Modules 16-19 RAW checklists built and audited; audit rounds
1-5 merged (`main` @ `abbe8f6`, CI run `52903613718` green) - backend
342/342 tests in 32 files, frontend lint + 62 files / 362 tests + build,
Playwright e2e 15/15 in 6 specs. Section 29's owner audit ran 25-26 Dec
(section 31). Razorpay Test Mode happy-path checkout verified 31 Dec 2026
with real test keys in `backend/.env` (gateway order `order_UIXSpzqPWL6YKc`,
captured payment `pay_UIXaLZTPkeJhnt`, order `SV-1798694969238-3FF325` placed
via signature-verified `/verify`). Module 1-19 closeout 31 Dec: XLSX sales +
ledger exports opened in Excel desktop via COM (no repair, zero formula
errors); the Razorpay-paid test order was cancelled and refunded Rs 7,499 to
the wallet with stock restored (wallet-credit refund path, not a Razorpay
Refund API call); disposable test fixtures deleted from dev Atlas (0
leftovers). Modules 1-19 code and local verification are closed (excluding
Module 20 / deployment, live keys and webhooks, and the gateway paths not
exercised in Round 5). Still open: deployment / CD (proposal in
`docs/CD-PROPOSAL.md`; nothing deployed) - Module 20 is the first deploy and
has no RAW file yet; see "Module 20 / Pre-Live Gate" below. Round 6
post-M19 audit fixes pushed 31 Dec 2026 (commit `f0a23be`, see Round 6 below),
CI run 52938017414 green: backend 352/352 in 32 files, frontend lint + 362
tests + build, Playwright e2e 15/15.
2 Jan 2027: Atlas access list cleared (all 31 `dev` temp IP entries removed via
the Admin API; 0 left - run `scripts/atlas-allow-ip.ps1` before the next dev
backend start); Razorpay test history left as-is (no API to delete it).
2 Jan 2027 (catalogue images): all 51 products rebuilt with official per-colour
galleries - 152 colours, 1143 images (3-8 per colour, hero-first): 47 products
from Samsung Mobile Press product galleries and 4 without press coverage from
Samsung India PDP galleries (galaxy-buds2, galaxy-buds-core, galaxy-tab-s10 via
Tab S10+ renders, galaxy-tab-s10-ultra). `product.images` holds the default
colour's 3-8 photos (within the 3-10 model/admin cap); each variant owns its
colour's images. `replaceVariants` accepts a seed-only `extraOwned` list for
colour photos outside the product gallery; `ProductDetail` shows only the
selected colour's images (no padding from other colours). 417 old seed jpgs
removed, 1143 new images uploaded to R2 under `seed-*` (417 old R2 keys left
until after the Atlas reseed). AdminDashboard yearly-chart test buckets made
relative to the current year (2022-2026 fixture broke on 1 Jan 2027).
Verified: frontend 363/363 + lint + build, backend 353/353 sequential,
scratch-DB seed run (5 products, twice) and admin variant re-save check.
Pushed and reseeded Atlas the same day (51 products, 204 variants verified;
temporary dev IP entry removed). Patchright browser pass caught variant images
on non-default colours still using local URLs; seedCatalog now rewrites colour
images to R2 URLs too (and copies every colour photo in local mode), Atlas was
reseeded again and the browser re-checked (Buds FE Mystic White, S25 Ultra
Titanium Jetblack, Tab S10 Platinum Silver, Gear IconX, listing cards; all R2
images loaded). Old R2 keys kept: 12 unlisted legacy products, 65 unlisted
variants and all 8 orders still reference them.
2 Jan 2027 (legacy R2 cleanup): 417 stale R2 seed keys deleted (only 138
referenced, 279 unreferenced; temp backup kept outside repo). Atlas purge
of 8 orders, 6 couponuses, 12 unlisted legacy products and 65 unlisted
variants; 4 coupon usedCounts recomputed to 0; 6 carts trimmed. Leftover
unlisted `test` product, its 1 active variant and 3 uploaded R2 files
removed. Final state: 51 active products, 204 active variants (7 unlisted
variants remain, 211 total), 1143 R2 seed keys (4 non-seed uploads remain,
1147 objects total).
Sections below keep their original dates as a build log.

## Module 18 plan

Full build plan: `docs/M18-PLAN.md`, kept as the original build contract.

Status 12 Dec: Phases 1-4 shipped on `week-3` and merged to `main`. Checkout,
orders, cancel and returns, the PDF invoice, admin order flow, return review
and inventory are live. At that point the backend suite was 82/82; it is 94/94
now, with frontend tests and e2e in CI (section 26).
Module 18 follow-ups also closed: friendly 5xx errors, 15-second API timeouts,
portal toasts, URL-driven admin filters, uncapped email search, cancelled-total
display, stale file cleanup (#23) and the error audit (#24). The closed lists
are at the end of this file. Also shipped on 12 Dec: the route loader mark is
used by every page and panel data load, and Inventory edits each option's stock
in place.

## UI conventions

- If a modal would run taller than 75% of the viewport, it becomes a page with
  its own route. Modals stay for confirms, pickers and one-screen forms.
  (10 Dec, user rule; the admin product editor is the first conversion.)
- The admin product editor lives at `/admin/products/new` and
  `/admin/products/:id`. The list page links to it and shows a notice from
  `location.state` after a save. Editing loads the product fresh on every
  visit, so a refresh never loses the form.

## 1. Research comparable e-commerce sites

- [x] Collect 8-10 references for the screens we have (home, product listing,
      product detail, cart, checkout, profile, admin) plus 2 premium outliers.
      Start with Amazon, Flipkart, Myntra, Nykaa, Zara, Apple, Samsung, Nike, IKEA.
- [x] For each, record the URL, a screenshot, and two lines: what to borrow and
      what to avoid. Note mobile behaviour separately.
- [x] Turn the notes into at most five concrete changes for Samverse, ranked by
      effort vs impact.

Done 10 Dec: `docs/RESEARCH.md` plus 45 screenshots in `docs/research/shots/`.
Nine sites, four to five screens each, and a 390 px mobile pass on five.
Three screens could not be reached without an account: Nykaa cart, Zara cart and
checkout, Nike product page. Proposal 1 (low-stock badge on variant chips) is
built; proposal 4 (accordion checkout) is assigned to Module 18.

Done when: `docs/RESEARCH.md` exists with the reference set and five proposals,
and at least one proposal is either built or rejected with a reason.

## 2. UI/UX skills for the agent

- [x] Audit the UI skills already installed (`design-taste-frontend`,
      `impeccable`, `web-design-guidelines`, `redesign-existing-projects`) and
      note which ones actually apply to a React/Tailwind e-commerce storefront.
- [x] Look for gaps: checkout UX, form accessibility, motion, data-viz. Search
      the OpenCode skill registry and GitHub before writing anything custom.
- [x] Install at most two new skills and run one on a real Samverse screen.

Done 10 Dec: findings, gaps and the two installs are in `docs/SKILLS-AUDIT.md`.
`find-animation-opportunities` was run on the app shell; its top pick (the bare
route fallback, which also wiped the header mid-navigation) is built as #18.
`better-accessibility` has not been applied to checkout yet, because checkout is
Module 18 scope.

Done when: a skill has produced a reviewed change in this repo, or a written
decision says the installed set is enough.

## 3. All media to object storage (S3, Cloudinary or R2)

Moved from `AGENTS.md` (added 30 Nov 2026, after the M16 review). Scope widened
2 Dec 2026: not just avatars.

- [x] Every uploaded binary moves out: avatars, product images (M17 needs 3+ per
      product), category images, and any future review photo. The DB keeps only
      `{ url, publicId }` - never bytes, never a local path.
- [x] Today avatars sit on local disk (`backend/uploads/avatars/`, multer
      diskStorage, served by Express `/uploads`); product art is inline SVG, so
      avatars are the only real upload to migrate.
- [x] Free-tier comparison, checked 2 Dec 2026:

  | Provider      | Free allowance                                                                                                                   | Catch                                                                             |
  | ------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
  | AWS S3        | No permanent free tier. New accounts get the Free plan: $100 credits plus up to $100 more, and the account closes after 6 months | The old 12-month 5 GB tier no longer exists for accounts opened after 15 Jul 2025 |
  | Cloudinary    | 25 credits/month, forever, no card. 1 credit = 1 GB stored, 1 GB delivered, or 1,000 transformations                             | Transformations, storage and bandwidth share the same 25 credits; not an S3 API   |
  | Cloudflare R2 | 10 GB stored, 1M Class A (writes), 10M Class B (reads) per month, free egress, permanent                                         | S3-compatible API, so the same SDK code works                                     |

- [x] Decision 4 Dec 2026: the mentor approved Cloudflare R2. Crop and resize in
      the browser before upload; Cloudinary not needed.
- [x] 5 Dec: `backend/src/utils/imageStore.js` uses R2 when all five `R2_*` keys
      are set, local disk otherwise. No code change is needed at activation.
- [x] 7 Dec: migration script written at `src/utils/migrateImagesToR2.js` with
      `npm run migrate:r2` (dry run) and `npm run migrate:r2:apply`. It refuses to
      run without all five keys, uploads with `publicId` as the R2 key, rewrites
      product and avatar URLs, and removes local files only after the DB write.
- [x] 7 Dec: bucket `samverse` created in Cloudflare; account id and bucket name
      are in `backend/.env` (account id read from the dashboard URL in the user's
      screenshot).
- [x] 7 Dec: user created `samverse-dev` (Object Read & Write, bucket `samverse`)
      and enabled the r2.dev public development URL. All five `R2_*` keys are now
      in `backend/.env`; `imageStore.backend()` returns `r2`.
- [x] 7 Dec: dry run reported 59 active products; apply uploaded 117 unique
      objects, rewrote their URLs and removed 126 local files. Six old test
      uploads remain on disk, unreferenced by active rows.
- [x] 7 Dec: verified headful — 12 of 12 cards load images from `r2.dev` with
      zero broken images; a public object returns HTTP 200.
- [x] 7 Dec: `seedCatalog.js` now writes R2 URLs when all five keys are present,
      so rerunning `npm run seed:catalog` no longer reverts them to local paths.
- [x] 7 Dec: `userService.updateAvatar` and `adminService.deleteUser` now use
      `imageStore`; avatar uploads go to R2 and old objects are removed on change
      or user deletion. The two multer configs merged into one memory upload.

Done when: uploads survive a redeploy with the local disk wiped, deleting a row
deletes the object, and the chosen provider's free limit is written in `docs/`.

## 5. Address validation and state field — done 10 Dec

Decided 5 Dec 2026 as a follow-up to the M17 mentoring session.

- [x] `state` is written from the PIN directory when an address is created, and
      refreshed whenever the PIN changes. The client never supplies it, so a
      crafted request cannot claim a state it does not deliver to.
      `couponService` already checked `address.state` from the checkout address;
      it just never had a value before. Existing rows were backfilled: 3 of 4
      filled, the fourth (`670089`, "Kozhikode") is not a real PIN and both
      directories agree, so it stays null until the owner corrects it.
- [x] Checkout already required an address: the place-order button was disabled
      and "View applicable coupons" refused to open without one. Left as is.
- [x] Validator choice: India Post `api.postalpincode.in` stays primary, with
      `api.dharun.dev/v1/pincode/<pin>` as the fallback only when India Post is
      unreachable. Both keyless and free; no paid vendor. Limits: PIN-level
      only, no street or building check; India Post answers HTTP 200 with
      `Status: "Error"` for unknown PINs; the fallback is a small third-party
      service and is never the first call.
- [x] Gate: the Verify button stays. A 6-digit PIN verifies on its own, the
      submit button is blocked while checking, and saving re-verifies if the
      PIN changed. The server rejects any PIN the directory knows is invalid and
      only fails open when the directory is unreachable, so a third-party
      outage never blocks a real customer.

Covered by `tests/pin-service.test.js` (6 cases, stubbed network) and a new
money-path case proving a state-restricted coupon reads the delivery address.

Done: a coupon is checked against the selected address's state, and an invalid
address cannot be saved.

## 6. Lazy loading and performance

Raised 5 Dec 2026; this also closes the "React perf" item left over from M15
(`checklist-M16.md`, topic 8). Do it after the M17 screens exist — there is
nothing to split until the product, cart and listing pages are built.

- [x] 7 Dec: all routes except Home are `React.lazy` with one `Suspense`
      fallback. Initial JS fell from 512.19 kB to 341.97 kB and the Vite >500 kB warning is gone. Headful pass on home, products, cart and admin
      login loaded each route correctly.
- [x] Product images use `loading="lazy"` in grids, thumbnails and related
      strips; the primary product image stays eager.
- [x] No blanket `memo` / `useMemo` — none was added without a measured need.
- [x] Server-side pagination stays (12 per page, max 50).

Done: initial JS 341.97 kB (was 512.19 kB), no Vite size warning, no layout
shift observed in the headful pass.

## 7. Seed a catalogue with real product photos

Decided 5 Dec: a seeded catalogue is acceptable for the review, and the mentor's
"use images, not CSS" feedback applies to these products.

- [x] 7 Dec: sourced 21 real Samsung product photos from Wikimedia Commons under
      CC BY / CC BY-SA, stored in `backend/seed-assets/products/` with credits in
      `ATTRIBUTION.md`. R2 activation was blocked by SBI declining international
      transactions, so images stay on local disk for now.
- [x] 7 Dec: `npm run seed:catalog` upserts 4 categories and 7 products, each with
      3 images, MRP, selling price, stock, highlights and description. Idempotent.
- [x] 7 Dec: replaced the Commons set with official Samsung studio renders from
      Samsung Mobile Press media assets and Samsung India product pages. Captions
      and source URLs are in `ATTRIBUTION.md`, which marks them demo-only.
- [x] 7 Dec: widened the catalogue to 59 products — 25 phones, 13 tablets, 13
      watches and 8 earbuds — using 42 image families so storage and size
      variants share one clean three-image set.
- [x] 7 Dec: colour-only rows were collapsed. Final rule (7 Dec, after review):
      one product per model with a variant picker — colour swatches do not
      change price, RAM/ROM options do, and a special-edition colour with a
      real price change gets its own product. Earbuds stopped at 8 at the time
      — Samsung had no more with usable official press images, so the earlier
      10-per-category target was not met on purpose. See the 10 Dec fix below.
- [x] 10 Dec: 10-per-category floor met. Added Galaxy Tab S11 and Tab S11 Ultra
      (Tablets 8 → 10) and Galaxy Buds Core and Buds2 (Earbuds 8 → 10), three
      images each, uploaded to R2 under their seed keys. Buds Core and Buds2
      photos come from Samsung India product pages because the press library
      has no new earbud sets. Counts now: Phones 17, Watches 13, Tablets 10,
      Earbuds 10. Prices on the four new rows are demo values, not live retail.
- [x] 7 Dec: product images use `object-contain` on a light panel in the grid,
      detail gallery, thumbnails and related strip, so the whole device is
      visible instead of being cropped. Rating appears only once reviews exist.
- [x] 7 Dec: white studio margins auto-trimmed from 98 of 126 seed images
      (content-bbox crop with padding); trimmed copies replaced the seed assets
      and were re-uploaded to the same R2 keys. Media panels are now pure white
      with tighter padding, so products render larger in the same card size.
      Auth pages gained a product-showcase panel, associated labels, and
      correct `autocomplete` values.
      Design direction: borrow Samsung's light image panel and centred product,
      but keep Samverse lively — no grey, lifeless clone. Amazon is the model
      for the left-side facet sidebar, the product detail layout, search, price
      presentation and discount badges. Skip Samsung's colour swatches and
      Compare control, which would make the storefront feel unlike Amazon.

Done: `npm run seed:catalog` produces a browsable 59-product catalogue; verified
headful at 1440×900 and 390×844 with no broken images or horizontal overflow.

## 8. Product-wise discount (automatic sale price)

The MRP strike-through is already shown, but `Product.price` is a fixed number;
every promotion today is a coupon applied at checkout. A product cannot go on
sale by itself.

- [x] Decide the shape: a `discount: { type, value, startsAt, endsAt }` block on
      `Product`, or a separate `ProductDiscount` collection for history and
      scheduling.
- [x] Decide stacking: the product discount changes the effective price before
      coupons; cap the combined discount at the cart value and never go below a
      floor.
- [x] Store the effective price and discount on the order line. The demo order
      currently keeps no line items, so a later price change rewrites history.
- [x] Show savings on listing and detail cards: MRP, effective price, % off and
      an "offer ends" label when a window is set.
- [x] Admin form to set or clear a discount, with validation (percent ≤ 100,
      effective price ≤ MRP).

Done when: a product can go on sale without a coupon, the storefront reflects it,
and a coupon still stacks on top without a negative total.

10 Dec: `Product.discount` holds `{ type: percent|flat, value, startsAt, endsAt }`
and is a schedule, not a stored price. `utils/pricing.js` decides if a window is
live and computes the effective price on every read, so a sale starts and ends
without a write job; a flat discount can never take an item below ₹1. Catalog,
cart, coupon quote and checkout all read the same helper, so listing, detail,
cart line, quote and order line agree. Order items now keep `mrp` beside `price`,
so a later price change cannot rewrite what was paid. Cards show the sale price,
% off and "Offer ends 12 Dec" when an end date is set. Admin form gets a Sale
discount block (none / percent / flat, value, optional start and end) with
validation; the list marks "On sale at ₹x".

Regression caught in review: admin reads had returned the discounted price, so
saving the edit form wrote the sale into the base price and into every variant
row. Admin views (`productService` and `variantService.attach(products, false)`)
now return base prices plus a `salePrice` field; only storefront views apply the
window. Verified: 10% on Fold6 shows ₹1,34,999 in shop with "Offer ends 12 Dec",
admin keeps ₹1,49,999 and "On sale at ₹1,34,999", an unchanged resave leaves the
base at ₹1,49,999, clearing the block restores ₹1,49,999. Coupon stacked to a
zero total, never negative. Tests 23/23.

## 9. Separate variants collection in MongoDB

`Product` holds one `price`, `stock` and image set. Real devices come in variants
(colour, storage, RAM) that each need their own price, stock and photos.

Decision 7 Dec: this is the answer to "don't deceive the buyer". One product per
model with a variant picker. Colour swatches change the photo but not the price;
RAM/ROM options change the price and are expected to. A colour that is a special
edition with a real price change is the only case that gets its own product row.

- [x] Add a `Variant` model: `product`, `sku`, `attributes` (e.g. colour and
      storage), `mrp`, `price`, `stock`, `images`, `status`.
- [x] Keep the first variant as the default so existing products and cart lines
      keep working; migrate the 59 seeded products into one variant each, then
      merge the storage/size rows into their parent model.
- [x] Cart line gains `variantId`; stock decrement and coupon product/category
      scope follow the variant's parent product.
- [x] Detail page gets a variant picker that swaps gallery and price; the
      listing shows the lowest variant price as "From ₹x".
- [x] Decide whether `Product.price`, `stock` and `images` stay as denormalised
      display fields or are derived from variants on read.

Done when: two variants of one product hold different prices and stock, and
adding either to the cart decrements the right row.

10 Dec: shipped as `variantModel` + `variantService`. `Variant` has storage and
colour attributes, per-variant MRP/price/stock/images and an `isDefault` flag.
`Product.price`/`mrp`/`stock` stay as denormalised display fields, synced to
cheapest active variant and summed stock after every variant or product write,
so sorting, filters and the low-stock card read one place.

`migrate:variants` created one default variant for all 60 products and merged
the 12 storage groups (24 rows) into parent models with two options each; merged
siblings are `unlisted` with `mergedInto`, never deleted, and their cart lines,
reviews and home placements were repointed. Seeded manifest went 59 → 47 rows
with a `variants[]` block, and a rerun updates options in place instead of
duplicating them.

Cart lines carry `variant` and every cart route takes `variantId`; guest carts
store it too. Checkout reserves and rolls back variant stock alongside product
stock, order items snapshot `variantLabel`, and coupons still scope to the
parent product/category. Detail page picker swaps price, stock, gallery (when a
variant has its own images) and cart line; cards show "From ₹x" on multi-option
models and their stepper only edits the default option. Admin product form has
an Options editor (storage, colour, MRP, price, stock, add/remove rows);
`PATCH /admin/products/:id/variants` replaces rows and unlists removed ones.

Backend tests 22/22 including "two options of one product keep their own stock
and cart line". Verified headful at 1280 and 390: picker swaps ₹1,49,999 ↔
₹1,64,999 with stock 5 ↔ 3, both lines sit in one cart with separate totals,
admin save moved total stock 8 → 9 and back, no horizontal overflow.

## 10. `couponuses` collection — reviewed 7 Dec, keep it

`CouponUse` already exists at `backend/src/models/couponUseModel.js`; MongoDB
stores it in `couponuses`. Every checkout inserts a row with `orderRef`, and
`checkCoupon` counts those rows to enforce `maxUsesPerUser`. `Coupon.usedCount`
is a separate global counter used for `maxUses`. They are not duplicates: one
tracks a user's history, the other a cheap global total. Embedding usage in the
`Coupon` document would grow without bound. No new collection is needed.

Not needed for the review, but hardening later: add a unique index on
`coupon + user + orderRef`, and wrap the stock decrement, `CouponUse.insertMany`
and `usedCount` increment in a transaction so a failed checkout cannot
double-count one of them. Done 25 Dec: checkout already runs those writes in
one transaction (10 Dec, section 15), and the unique index now backs it.

## 11. Settings page — Flipkart pass, first build 8 Dec

- [x] Borrowed Flipkart's information architecture, not its skin: both
      `/profile` and `/profile/edit` now sit beside a sticky settings rail
      (My Profile, Personal information, Change email, Security settings,
      Saved addresses, My wishlist, Coupons, Sign out) in Samverse colours.
- [x] Settings sections carry anchor ids (`#personal`, `#email`, `#password`,
      `#addresses`) and the rail scrolls to them. Save/Cancel behaviour on
      Edit Profile is unchanged.

## 12. Cash-on-delivery control in admin settings

- [x] 7 Dec: `Product.codEligible` exists, seeded `true` for every product as the
      user asked. The listing card shows "Cash on delivery".
- [x] 7 Dec: admin product editor has a per-product COD toggle, persisted via
      `productService`. Kept per product; bulk/global settings are not needed
      for the demo.

## 13. Home page is curated, not random — done 7 Dec

- [x] Home no longer renders the static `data/products.js` catalogue. Every
      product on it is chosen explicitly with `Product.homePlacement`:
      `hero`, `featured`, `bestseller` or `none`.
- [x] `GET /products/home` serves the three sections from MongoDB; the admin
      product editor has a placement select, so changing the home page is an
      admin action, not a code change.
- [x] Category tiles come from the API, exclude the system Uncategorized row and
      follow phones → tablets → watches → earbuds. "Recently Viewed" reads real
      browsing history from localStorage and hides itself when empty.
- [x] 7 Dec: dedicated Deal of the Day is a product placement (`deal`) with an
      optional admin-set `dealEndsAt`; the home section shows one hero deal
      with a live countdown and hides itself when no active deal exists.
- [x] 11 Dec: admin "Home page" screen at `/admin/home`. Picks are reordered by
      hand per section (hero, deal, featured, bestsellers), added from a product
      dropdown, and removed with one click. `HomeConfig` holds the featured and
      bestseller slot counts so the owner can change them without touching a
      product. One `bulkWrite` saves the whole page, including clearing products
      that left it, so a partial save cannot leave one product in two sections.

## 14. Separate `Cart` collection — done 7 Dec

- [x] `Cart` is its own collection: sparse unique `user` and `sessionId`,
      `items[]` (product + quantity), `couponCodes`, `addressId`, `expiresAt`.
      `User.cart` was removed from the schema and its rows were migrated by
      a one-off `src/utils/migrateCarts.js`, deleted after the migration ran.
- [x] Guests get a server cart at `GET/POST/PATCH/DELETE /cart`, keyed by an
      `x-cart-session` id kept in localStorage. The old localStorage item array
      is gone; `guestCart.js` now calls the API.
- [x] Login merges the server guest cart into the user cart and deletes the
      guest cart on all four login paths. `couponService` reads and clears the
      `Cart` document instead of `User.cart`.
- [x] Verified: guest add/patch/remove, login merge, user add/set/remove, coupon
      quote and demo checkout (cart empty afterwards, coupon use recorded).
- [x] 7 Dec: shared shop state (`ShopContext`) drives header badges and every
      Add/stepper surface, so counts update immediately without reload. Guests
      can change quantity and remove items on the cart page.
- [x] 7 Dec: `POST /user/coupons/applicable` evaluates every live coupon
      against the current cart/address; the cart modal lists applicable coupons
      first (with computed saving and one-tap apply), then ineligible ones with
      reasons.
- [x] 10 Dec: guest carts expire 7 days after the last write. `ensureCart`
      stamps `expiresAt`, every guest mutation refreshes it, and a TTL index
      (`expireAfterSeconds: 0`) deletes the row. Signed-in carts stay `null` and
      are never touched. Five tests cover create, refresh, remove, user carts
      and the index.
- [x] Abandoned-cart analysis dropped 10 Dec: it is marketing reporting, not
      cart behaviour.

## 15. Audit pass — 7 Dec

Checked: public API health, build, lint, git state, R2 objects, cart/coupon/
checkout flows, avatar upload, home/products/detail/cart/admin screens.

Fixed in the same pass:

- `AdminUsers.jsx` called a non-existent `setTick` after deleting a user not on
  the last page — that crashed the action. It now removes the row locally.
- Avatar upload and deletion bypassed R2; both use `imageStore` now.
- `npm run lint` had one error and two hook warnings; it is clean now.
- Route splitting removed the >500 kB bundle warning.
- `data/products.js` held an unused static catalogue; only the `rupees` helper
  survived, moved to `utils/money.js`.
- Seed log no longer claims local images while R2 is active.

Done after the audit:

- [x] 7 Dec: `backend/tests/money-path.test.js` now covers the server guest
      cart, login merge, coupon quote rules, successful checkout side effects,
      simulated coupon-write failure, and insufficient-stock checkout. Run it
      with `cd backend && npm test`; fixtures are disposable and cleaned up.
      15 Dec: the suite now runs on a local single-node replica set
      (`samverse_test`, see section 27), not Atlas.
- [x] 7 Dec: checkout now reserves stock with a conditional `stock >= quantity`
      update, increments `usedCount` only while below `maxUses`, and rolls back
      coupon-use rows, usage counters and reserved stock if a later write fails.

Still open:

- [x] 10 Dec: checkout writes are now one MongoDB transaction. The database moved
      to an Atlas M0 cluster in Mumbai (`samverse.juo5bjf.mongodb.net`), which is
      a replica set, so stock decrements, coupon-use rows, `usedCount` increments,
      order creation and the cart clear commit or roll back together. The
      compensating rollback is deleted. Guest cart expiry still works (TTL index
      rebuilt on Atlas).
- [x] 31 Dec 2026: per-user coupon cap concurrency confirmed closed - the
      unconditional `$inc usedCount` inside the transaction conflicts on the
      `Coupon` document for parallel checkouts, retries on a fresh snapshot and
      sees the committed `CouponUse` row; regression test in
      `tests/money-path.test.js` (`Promise.allSettled`, two parallel orders,
      `maxUsesPerUser: 1` -> one passes, one fails).
- [x] 25 Dec: `CouponUse` has a unique `coupon + user + orderRef` index, and
      checkout recounts the user's uses inside the transaction after the
      `usedCount` increment. A concurrent second checkout conflicts on the
      Coupon write, retries on a fresh snapshot, sees the committed use row and
      fails with "You have already used ..." before committing.

## 16. Storefront listing foundations — done 7 Dec

- [x] All listing state lives in the URL: `search`, `category` slug, `sort`,
      `page`, price/battery bounds, and facet groups. Links are shareable and
      survive reload, Back, and Forward.
- [x] Filter sections are collapsible (Flipkart-style chevrons) and the sidebar
      is sticky on desktop; it stacks above results on mobile.
- [x] Default sort is Featured: admin placement first (featured, hero,
      bestseller), then rating, then newest. Sort uses a custom accessible
      dropdown instead of the native select.
- [x] Only the header search remains; it submits to `?search=...`. The duplicate
      listing-page search was removed.
- [x] Scroll opens at top on new pages and restores on Back/Forward.
- [x] Storefront width is fluid up to 1440px (narrowed from 1600px on 8 Dec so
      hero banners stop stretching); the system Uncategorized category
      no longer appears as a shopper filter.

## 17. Admin pass, reviews, and offers — done 7 Dec

- [x] Reviews publish instantly on submit with rating recalculation; existing
      pending reviews were approved. Admin Reviews defaults to Approved and
      supports debounced search across title/body/shopper/product.
- [x] `npm run seed:coupons` seeds WELCOME100 plus Christmas/New Year offers
      (CHRISTMAS10, XMAS300, FESTIVE5, NEWYEAR15) expiring 26 Dec 2026 /
      2 Jan 2027. Reruns preserve `usedCount`.
- [x] Admin Coupons search is truly debounced; Category/Product scopes now have
      target pickers, errors render inside the modal, and the table shows scope
      and minimum-cart columns.
- [x] Product editor: draggable image tiles (arrow buttons retained), COD
      toggle backed by `Product.codEligible`, placement/COD shown in the table.
- [x] Categories list shows active product counts. Seeded admin phone is now
      `null` instead of a placeholder number.

## 18. Animated logo loader - done 10 Dec

- [x] Explore turning the Samverse logo mark into a loading animation (SVG
      path draw / pulse) for the route `Suspense` fallback and busy buttons.
      Built as `components/LogoLoader.jsx`: the mark breathes. A drawn-outline
      version was tried first and abandoned, because at 48 px a half-traced
      outline reads as a broken glyph. Busy buttons keep their text swap.
- [x] Keep it light: respect `prefers-reduced-motion`, keep text fallback for
      screen readers, and avoid delaying perceived load.
- [x] Also fixed while in there: the fallback boundary sat above `Header`, so
      any slow route chunk blanked the whole page. It now sits inside `main`
      (and inside the admin shell), so the header stays put.

Reduced motion freezes the mark at full opacity. "Loading page…" fades in only
after 700 ms, so a normal route change shows the mark alone and never flashes
words. Screen readers get a `role="status"` announcement immediately.

## 19. Figma Phase A steals and storefront UX fixes — done 8 Dec

- [x] Support page (`/support`) with FAQ/shipping/returns sections from real
      features, mailto contact form, and footer category/support links wired.
- [x] 500 page in the 404 style plus `ErrorBoundary` around storefront and
      admin routes, so render and lazy-load failures show a recoverable page.
- [x] Buy Now on product detail, honest free-delivery/COD lines, amber
      "Only X left" at stock 5 or below. No invented delivery dates.
- [x] Checkout persists a minimal `Order` (items, address, coupon lines,
      totals) inside the existing rollback. Receipt shows items, per-coupon
      savings, and address, and survives refresh via `?order=REF`
      (`GET /user/orders/:orderRef`, owner only).
- [x] Reviews: per-star distribution bars from the API payload and a
      Verified Buyer badge driven by persisted orders. The pending queue is
      gone (reviews auto-publish; admin keeps Approved/Rejected/All).
- [x] Google/Facebook callback no longer strands signed-in users on a stale
      error screen; OAuth state cookie window raised from 10 to 20 minutes.
- [x] Product specs redesigned as one full-width table. Admin product editor
      gained a guided Specifications section (previously specs were seed-only),
      one-per-line highlights, and a warning when more than one active Deal
      of the Day exists (the soonest-ending deal is the home hero).
- [x] OTP success moments: signup verify and password reset show a success
      screen that auto-continues home after 3 seconds with a Go home button;
      profile change-password confirms in a closeable modal.
- [x] Listing sort sits beside the title, discount badges grew, cards carry
      Deal/Bestseller badges, steppers enlarged everywhere, all prices use
      Indian formatting, and em dashes plus backstage copy were removed from
      storefront and admin text.
- [x] Phase B built 8 Dec: helpful votes (one toggle per user, self-votes
      blocked) and review photos (up to 3, stored via the shared image store).
- [x] Detail page, 8 Dec: thumbnails moved to a sticky left rail, specs became
      two-column collapsible groups (first group open), long descriptions get
      a View more toggle (arms at 220 chars), and stepper glyphs grew.

## 20. Friend site (Mobifys) inspiration pass — done 8 Dec

- [x] Header category nav row (All Products, live categories, Coupons,
      Support) on desktop; footer fold maths updated for the taller header.
- [x] Deliver-to chip: signed-in users see their default address city and
      PIN; guests can save a 6-digit pincode (`localStorage`). Preference
      only; checkout still uses the selected saved address.
- [x] Header user dropdown (Profile, Addresses, Wishlist, Coupons, Sign out).
- [x] Cards: Featured badge for featured placement, brand shown beside
      category.
- [x] Detail gallery prev/next arrows and 1/N counter.
- [x] Available offers box on detail: live coupons that apply to the product
      (scope all/product/category), with Copy buttons.
- [x] Listing: price preset chips (Any, Under 25k, 25k to 50k, 50k to 1L,
      Above 1L) beside min/max inputs, and a Brand facet with live counts
      (company catalogue is single-brand today, so it reads Samsung 59).
- [x] Admin products: low-stock banner (stock 5 or fewer, from the API) and
      brand suggestions in the editor.
- [x] Not taken, decided 10 Dec: hero carousel, a separate Brands collection,
      and dashboard widgets. Variant pickers were built as #9. Brands would hold
      one row while the catalogue is single-brand; widgets need the orders module
      from Module 18. Revisit only if the catalogue becomes multi-brand.

## 21. Module 17 review pendings — done 9 Dec

- [x] Product form validation: `react-hook-form` with field-level errors, special
      characters rejected, selling price above 0 and never above MRP, RAM and
      storage positive whole numbers. Server validator mirrors every rule; 9
      validator tests.
- [x] Category page error: not reproducible on current `week-2`. Facets, sort,
      pagination, price/battery filters and empty states pass headful with zero
      console errors; the earlier 502s came from a stopped backend.
- [x] Wishlist UI: richer cards, stock states, server-side move-to-cart.
- [x] Stock limit notice: cart add and stepper reject more than
      `min(stock, 10)` with a 400 message, shown on the card, detail page and
      cart banner.
- [x] Stock only moves on order: a test asserts cart add, quantity change and
      remove never touch `Product.stock`, while checkout decrements it.
- [x] Not Available page: unlisted or blocked-category products return 409
      `PRODUCT_UNAVAILABLE` and render the page; deleted or missing products
      stay 404.
- [x] Invalid admin URL: the wildcard route renders a 404 inside the admin shell
      instead of redirecting to Users.
- [x] Block Category: admin Block/Unblock with confirmation. A blocked category
      and its products leave the header nav, footer, home tiles, facets,
      listings and direct product URLs, while admin still sees both. The system
      Uncategorized row cannot be blocked.
- [x] Found while verifying: footer categories were hardcoded (a blocked
      category still showed there) and are now read from the API; the cart page
      no longer overflows at 390px.

## 22. Auth: short-lived access token + refresh token - done 11 Dec

Asked 30 Nov 2026, only ever written down as "Planned" in
`docs/PROJECT-GUIDE.md`. A single 7-day JWT in `localStorage` could not be
revoked, so a stolen copy stayed valid for a week.

- [x] Access token: 15 minutes, same `{ id, role }` payload.
- [x] Refresh token: 30 days, random 256-bit value, stored as a SHA-256 hash in
      `RefreshToken` (`user`, `tokenHash`, `expiresAt`, `revokedAt`,
      `replacedBy`) with a TTL index. Every sign-in writes its own row, so a
      second device does not end the first.
- [x] `POST /user/auth/refresh` rotates on every use. Replaying a rotated token
      revokes every live row for that user, not just the one presented.
- [x] `POST /user/auth/logout` deletes the presented row; the header and the
      admin shell call it before clearing local state.
- [x] A blocked account is refused at refresh; a deleted one no longer resolves,
      so both cascades happen without a separate revoke hook.
- [x] Password reset revokes every session for that user before issuing a new one.
- [x] Clients: both axios instances (`api/axios.js`, `api/admin.js`) retry once
      after a 401, sharing one in-flight renewal so parallel requests do not
      race. A failed renewal clears the session and redirects to the right sign-in.
- [x] Tests: `backend/tests/refresh-token.test.js` covers rotation, reuse
      detection, logout, the two-cookie split and the OAuth exchange. Full
      suite 43/43.
- [x] Branch `auth-refresh-tokens` cut from `week-2`; merged back with `--no-ff`.

Design notes, recorded here so they are not rediscovered later:

- The refresh token lives in an **httpOnly SameSite=Lax cookie**, not
  `localStorage`: shoppers use `refreshToken`, staff use `adminRefresh`, so page
  scripts never see either value and a shopper session and an admin session can
  coexist in one browser. The API has an explicit origin list plus
  `credentials: true`; the SPA reaches `/api` on its own origin.
- Two refresh routes (`/auth/refresh` and `/admin/auth/refresh`) collapsed into
  one public route. The body carries `scope: "admin"` to pick the staff cookie;
  the access token still carries the role, and admin routes still run
  `adminOnly`.
- Rotation runs in a MongoDB transaction: revoking the old row and inserting the
  new one commit together, so a crash cannot leave a user with a dead token and
  no replacement.
- OAuth no longer puts tokens in the redirect URL. The callback stores a hashed,
  single-use code that expires in two minutes; `POST /user/auth/oauth/exchange`
  swaps it for a session.

## 23. Remove unwanted files and folders

- [x] Removed `frontend/src/assets/` on 12 Dec: `hero.png`, `react.svg`,
      `vite.svg`, none referenced by code.
- [x] Removed `frontend/public/brand/` on 12 Dec (three tracked loader files and
      two untracked mark files). Nothing referenced them; the logo is drawn in
      JSX and CSS.
- [x] Dropped the empty `tmp_tx_probe` collection in Atlas on 12 Dec.
- [x] Scanned tracked files for `.bak`, `.old`, `.orig`, `.tmp`, `.log`,
      `node_modules` and `dist` leftovers: none.
- [x] Removed `frontend/src/components/lab/LabD.jsx` on 13 Dec: untracked,
      imported by nothing. The three guest carts left in Atlas expire on their
      own through the 7-day `expiresAt` TTL, so no manual delete was needed.
- [x] Stale data removed during the 12 Dec audit: test users, order, cart,
      address, refresh tokens and OTP rows; 2 orphan variants and 2 orphan
      addresses; the ₹110 junk order (stock restored). Final counts verified.

## Cart and wishlist wiring — done 5 Dec

- [x] The server-side guest cart merges into the user's `Cart` document on all
      four login paths and the guest row is deleted afterwards (7 Dec).
- [x] Product detail uses the server cart for signed-in users and the guest cart
      otherwise; wishlist toggle and move-to-cart are wired.

## 24. User-facing errors: no raw text, always on top

Reported 11 Dec from a Mongo Atlas outage: the products page printed the raw
driver error `0C0C0000:error:0A000438:SSL routines::ssl3_read_bytes...` into a
red banner, and on some screens the error renders behind an open modal.

- [x] Every 5xx now returns "Something went wrong on our side. Please try
      again." from `errorMiddleware`; the driver text stays in the server log.
      A 4xx message written for the UI still passes through.
- [x] Audited every `catch`: the storefront never reads `err.message`, and the
      only raw text it could show was a 5xx message. Covered by
      `tests/errorMiddleware.test.js` plus a money-path assertion.
- [x] `ToastHost` renders through a portal on `document.body` at `z-[80]`, above
      the modal layer (`z-50`/`z-60`). The coupon failure inside the cart modal
      uses it.
- [x] Both API clients time out after 15 seconds, including the token refresh
      calls, so a hung request fails into the normal error state.
- [x] Admin side shares the same contract: 5xx text is never rendered; admin 4xx
      messages stay readable for the owner.

## Module 18 — closed 12 Dec 2026

- [x] Order model migration: status ladder `placed -> packed -> shipped ->
      delivered`, `cancelled` and `returned` terminal, status history.
      (Revised 31 Dec 2026: `packed` removed, `out_for_delivery` added,
      cancellable only from `placed`, `pending`/`packed` migrate to `placed`.)
- [x] Accordion checkout, COD, success page, order list and detail, cancel an
      item or the whole order, return request.
- [x] Server-side PDF invoice at `GET /user/orders/:orderRef/invoice` (pdfkit).
- [x] Admin order list with ref/email search, status filter, four sorts and
      pagination.
- [x] Admin order detail with guarded status transitions, guarded cancel, a
      returns queue and per-line approve/decline.
- [x] Inventory page at `/admin/inventory`: search, All/Low/Out filter, inline
      stock edit through `PATCH /admin/products/:id/stock`.
- [x] Phase 4 verification: wishlist -> move to cart -> checkout -> COD ->
      success -> order detail -> cancel one item -> deliver -> request a return
      on the other -> admin approves -> invoice download. Negative checks:
      another user's order (404), double cancel (409), invalid transition (400),
      empty return reason (inline error), unlisted product (409), product in a
      hidden category (409 and absent from listing, category page and home).

Backlog found during Phase 4:

- [x] Admin filters now live in the URL (`useSearchParams`): `?return=requested`
      opens the returns queue, and status, search, sort, page and limit survive a
      reload. URL writes use replace, so Back leaves the page.
- [x] Email search covers every shopper; the 50-user cap is gone.
- [x] Inventory edits each option's stock in place. `PATCH
      /admin/products/:id/variants/:variantId/stock` updates one option and syncs
      the product total; the product-level route still refuses multi-option
      products. Built 12 Dec; two tests in `inventory.test.js`.
- [x] Cancelled totals: the admin list keeps the original total and adds a "Due"
      line when it differs; the detail already showed both; the PDF strikes
      cancelled line amounts (returned rows keep the amount plus a "refunded
      separately" note).

## 25. Full audit - 12 Dec 2026

Report and fix list: `docs/AUDIT-2026-12-12.md`.

- [x] ~~Orphan orders: the ₹110 test order was deleted and its stock restored;
      the real order `SV-1796707380076-20CE4A` stays as a financial record and
      now shows "Deleted account" in the admin list and detail (13 Dec 2026).~~
- [x] ~~Untracked lab work in `frontend/src/components/lab/` was deleted
      (13 Dec 2026).~~
- [x] Auth hardening (13 Dec 2026): access tokens for shoppers and staff are
      memory-only; a reload renews through the HttpOnly refresh cookie. Old
      `token`/`adminToken` keys are purged on load. Verified in the browser:
      sign-in, hard reload on `/profile`, `/orders` and `/admin/orders`,
      sign-out, and legacy-key purge; lint and build clean.

## 26. Frontend tests and CI - started 15 Dec 2026

- [x] 15 Dec: Vitest 5.1 + jsdom 31 + Testing Library installed. `npm test` in
      `frontend/` runs 40 tests over `utils/money.js`, `date.js`, `phone.js`,
      `orderStatus.js`, `guestCart.js`, `offers.js`, `useDialog` (shared
      dialogs), `api/auth.js` (no token in localStorage) and `ProductCard`.
      Config is the `test` block in `vite.config.js` plus `src/test/setup.js`.
      Lint and build stay clean. No coverage threshold.
- [x] 15 Dec: Browser e2e: Playwright 1.66, Chromium only. Four spec files, five
      flows: guest browse and cart, sign-in plus hard reload, coupon apply, COD
      checkout, admin order view. Root `npm run e2e`. Ten consecutive clean
      local runs (18-22 s each) before it joined CI.
- [x] E2E data: local replica-set database `samverse_e2e`, not Atlas. The seed
      aborts unless the database name ends in `_e2e`, and seed plus teardown
      touch only that database. The API runs on :5100 and the built SPA is
      previewed on :4173 behind the same `/api` proxy production uses, so the
      refresh cookie stays same-origin; dev servers on :5000/:5173 are never
      reused.
- [x] 15 Dec: GitHub Actions (`.github/workflows/ci.yml`) runs on push to `main`
      and on pull requests. Backend job starts `mongo:8.0` as a single-node
      replica set (`rs0`, waits for primary) and runs the 94 tests; frontend job
      runs lint, the 40 Vitest tests and the build. First run green: backend 24 s,
      frontend 18 s. Repo is public, so free.
- [x] 15 Dec: e2e job added to CI after the ten clean local runs: `mongo:8.0`
      replica set, `npm ci` at root plus backend and frontend, Chromium install,
      `npm run e2e`, and the HTML report plus traces uploaded on failure.
      First CI run green 15 Dec: 5/5 in 13 s (run `49478988117`).
- [x] 15 Dec: closure review passed (no P0-P2 open). Two P3 fixes: the e2e API
      and seed skip dotenv under `NODE_ENV=test`, so `backend/.env` (real SMTP,
      R2, admin, Atlas URI) never leaks into a disposable run; `e2e/helpers.js`
      reads credentials from `backend/tests/e2e.env` instead of repeating them.
- [ ] CD: proposal in `docs/CD-PROPOSAL.md` (15 Dec) - host options and rough
      cost, single-origin layout, env vars and steps. Nothing deployed; owner
      picks the host first. Serve the SPA from Express on one origin; split
      sites break the refresh cookie.
- Order: CD next.

## 27. Follow-up audit - 14 Dec 2026

Second pass over the repo: 18 findings. Fixed in `c1ec083` (1-4, 15) and
`ba8af16` (5-14, 16-18). Report section: `docs/AUDIT-2026-12-12.md`.

- [x] Backend test script now sets `NODE_ENV=test` (`tests/test.env`); the
      general write limiter skips that environment, so the growing suite cannot
      hit 429.
- [x] 15 Dec: `tests/test.env` pins `MONGO_URI` to a local single-node replica
      set (`mongodb://127.0.0.1:27017/samverse_test?replicaSet=rs0`). The suite
      is offline, no longer writes to the Atlas `samverse` database, and runs in
      6 s instead of 66 s. Setup: `replication.replSetName: rs0` in `mongod.cfg`,
      service restart, `rs.initiate()` once. The one test that read a
      pre-existing category now creates its own.
- [x] 15 Dec: a guest-cart line rejected during login merge is now kept in the
      user cart as an unavailable line instead of being dropped, and the shopper
      can remove it. The reason still comes back in `skipped` for the toast.
- [x] Regression tests: 6 (facets) and 8 (local uploads) in
      `backend/tests/catalog.test.js` and `backend/tests/uploads.test.js`,
      11 in `money-path.test.js`. Finding 12's API payload (coupon scope and
      targets) is pinned in `catalog.test.js`; the product page's own
      `applicableOffers` filter is tested in `frontend/src/utils/offers.test.js`.
      Backend suite 94/94, frontend 40/40.
- [ ] CD remains open in section 26; browser e2e is done (15 Dec, 5 flows) and
      the frontend unit and component tests are done (15 Dec, 40 tests).

## 28. Site audit fixes - 16 Dec 2026

Owner walked the running site before the Module 18 review. Eight items, written
down before any code change so a failed fix cannot lose the requirement. Each
closes only when the acceptance line holds in the browser; a green test alone
does not close it. Direction questions are marked Q1-Q5 and answered before the
item starts.

Already done before this list: 14 leftover accounts (13 `money-path-*` test
users and one disposable mailbox) plus their 3 orders, 11 carts, 12 refresh
tokens and 3 coupon uses were deleted from the dev database. 3 users remain.

Direction answers: Q1 - list only coupons that pass the current cart/address,
put the rest behind a "not applicable" group with the reason. Q2 - widen to
1200px, not full-bleed; work order runs data first (5, 1, 2, 8, 4, 6, 7, 3).
Q3 - one step back with a confirm, log every transition, cancel asks for a
reason and stays final. Q4 - its own Returns page in the admin sidebar; keep
the Orders "Returns queue" button. Q5 - delete the test rows, guard the tests
against the dev database.

- [x] **1. Coupon panel promises coupons that cannot apply.** In the cart's
      "Coupons for this cart" panel every coupon renders with an `Applied`
      button, including codes that fail stacking, and the order summary beneath
      prints red "Only one catalog coupon can be applied" errors for codes the
      shopper never chose. Fix: the panel lists only coupons that pass the
      current cart and address rules; nothing is pre-marked as applied; an error
      appears only for a code the shopper typed or clicked. Inapplicable codes
      move behind a "not applicable" group with the reason, not a red wall.
      Acceptance: on a cart that qualifies for one catalog and one payment
      coupon, the panel shows those two and no red rows.
      Direction: Q1.
      Done: applicable coupons list with an Apply button, no pre-marked
      "Applied" state, red rejection rows removed; expired and non-matching
      codes sit under "Not applicable right now" with the reason. Verified in
      the cart dialog with 4 applicable codes and XMAS300 (category) excluded.

- [x] **2. Checkout coupon block and page width.** The review step prints every
      available coupon as a chip (test codes included), wrapping to three lines
      under the code field, and the whole checkout card is a narrow column with
      wide empty margins on a 1440px screen. Fix: show the three coupons that
      save the most, then a "View all coupons" link that opens the panel from
      item 1; widen the checkout container. Acceptance: one row of chips at
      1280px and wider; no horizontal dead space wider than 120px per side.
      Direction: Q2 (how wide is "full width").
      Done: checkout container 1200px (shop pages use 1440; the owner asked
      not to stretch a page that has nothing to fill the extra width). At
      1440px that leaves 120px each side, at 1280px 40px - both inside the
      acceptance limit, and the three top-saving chips stay on one row.
      "View all N coupons" expands the remaining chips inline; checkout has no
      coupon modal, so this is the noted deviation from "opens the panel".

- [x] **3. Order confirmation page looks hand-drawn.** The success screen uses a
      crude blue truck glyph with a green tick and sits in a narrow card inside
      a mostly empty page. Fix: replace the glyph with a proper success mark
      consistent with the storefront icons and give the card the same width as
      the widened checkout. Acceptance: the mark reads as "order placed" at a
      glance and matches the icon set used in the header and footer.
      Done: truck glyph replaced by a circled check mark drawn at the header's
      1.8 stroke weight in the brand green; card sits at the same 1200px width
      as checkout. Verified on a real placed order.

- [x] **4. No undo on admin order status.** "Mark packed" moved the order and
      the page showed "Order moved to Packed" with no way back; "Mark shipped"
      and "Cancel order" are both single clicks. Fix: allow stepping a status
      back at least one step, with a confirm dialog, record every transition
      (status, actor, time) and make the green banner dismissible. Cancelling
      stays irreversible once confirmed but must ask for the reason first.
      Acceptance: an accidental "Mark packed" can be reverted by the admin
      without cancelling the order, and the timeline shows both changes.
      Direction: Q3.
      Done: "Step back to <status>" button with a confirm dialog; every
      transition stamped with actor and time (timeline shows "staff"). The
      green banner has a dismiss control. Cancel opens a reason box, stores the
      reason on the order, and has no action buttons after it is confirmed.
      Verified by marking packed, stepping back to placed, and cancelling with
      a reason. (31 Dec 2026: packed replaced by shipped / out for delivery /
      delivered; the same step-back + confirm + reason flow now covers those.)

- [x] **5. Test data is visible in the shop.** Product management lists 26
      `Money Path Product *` rows with broken thumbnails and no category, and
      the coupon panel lists 13 `MP*` disposable coupons (Q1's screenshot).
      They are leftovers from a money-path test run that wrote to the dev
      database. Fix: delete those products and coupons after confirming no
      order references them (both current orders embed their own item snapshots,
      so order history stays readable), and add a guard so a test run cannot
      write to the dev database again. Acceptance: product management shows only
      the Samsung catalogue; the coupon panel shows only real campaigns.
      Direction: Q5 (confirm the delete).
      Done: 26 `Money Path Product *` products, 13 `MP*` coupons and 1 coupon
      use deleted (also 15 orphaned test addresses from those deleted users).
      Catalogue now 64 products, 66 variants, 6 coupons. Guard: every backend
      test loads `backend/tests/test.env`, which holds a test-only JWT secret,
      so a stray test run cannot reach the Atlas dev database through
      `backend/.env`.

- [x] **6. Returns has no place in the admin navigation.** A return request is
      only reachable through a "Returns queue" button inside Orders. Fix: a
      `Returns` item in the admin sidebar with its own page listing each return
      request: order reference, customer, item, reason, requested date and
      current state, with the approve/reject actions that already exist.
      Acceptance: a pending return is visible in two clicks from the dashboard.
      Direction: Q4.
      Done: `Returns` item in the admin sidebar with its own page listing order
      reference, customer, item, reason, requested date and state, plus
      Approve/Decline on waiting rows. The Orders "Returns queue" filter button
      stays. Verified: a pending return appeared one click from the sidebar and
      approving it flipped the row to Approved.

- [x] **7. Customer Orders page needs retail-site structure.** It is one row
      per order with a status chip and a "View details" button. The owner asked
      for the Flipkart layout: a left filter rail (order status, order time),
      a search field with a real button, and one card per order holding the
      product thumbnail, name, price, a status line with the date and the next
      action (invoice, return, review). Fix: rebuild `Orders.jsx` to that shape;
      filters drive the query the same way the admin list does. Acceptance: the
      page's state and next action are readable without opening the order.
      Direction: Q2 (work order versus the other items).
      Done: left status rail, search field with a real button, one card per
      order with thumbnails, name, reference, status + date, total, and the
      next action spelled out: Cancel order while in transit, Return item once
      delivered, Invoice for cancelled or returned orders. Invoice download
      shares one helper with the order detail page.

- [x] **8. Same order shows two different statuses.** Admin Orders lists
      `SV-1797403835672-E5D406` as `Delivered`; the customer Orders page shows
      the same reference as `Returned`. Found while logging this list. Fix: one
      derived display status used by both screens, with the return state layered
      on top rather than replacing the order state. Acceptance: both screens
      print the same words for the same order.
      Done: one `displayStatus` helper renders "Delivered · Returned" wherever
      a returned order shows, on both the admin and customer screens. Verified
      with the same reference reading identically in both lists.

Verification: backend tests 97/97, frontend 40/40, lint clean. Both storefront
and admin were walked in a real browser at 1280px and 1440px. The temporary
orders, address and stock reservation used for the return/undo checks were
removed afterwards; the two real orders stay.

## 29. Owner audit - sectioned pass - planned 16 Dec 2026

Executed 25-26 Dec 2026 on disposable local stacks - see section 31
(A-01..A-38 on `fix/audit-g1-g8`), section 37, audit rounds 1-4, and the
axe/reflow pass.

Owner plan for the next audit pass, written down before it starts. This entry is
documentation only: no code change and no audit run here.

Goal: audit the site in small sections - test each section thoroughly, note what
should improve, then group related findings and hand each group to the
code-fixing AI as one batch.

Method:

- One section at a time against the running app. Tick a section only after its
  findings are written down.
- Every finding gets: id (for example `A-07`), section, severity P0-P3, route
  or file, what happened vs what should happen, evidence (screenshot path,
  console error, API response).
- Group by blast radius, not just topic: money path (checkout, coupons, cancel,
  returns, invoice) alone; auth/session alone; cosmetic UI batched.
- One group per prompt to the fixing AI. After each group is fixed: re-test that
  section, then run backend and frontend suites (and e2e when the change touches
  a flow) before closing the group.
- Playwright e2e already covers the happy paths. Spend the manual sections on
  what it cannot judge - copy, edge cases, empty states, accessibility, mobile
  layout - not on re-clicking the golden path.

Section checklist - executed 25-26 Dec 2026 on disposable local stacks:
38 findings (A-01..A-38) written up and fixed (section 31; later re-verified
in audit rounds 1-4, plus the axe/reflow pass in section 31).

Storefront:

- [x] Home.
- [x] Listing, search, facets, sort.
- [x] Product detail: gallery, variants, offers, specs, reviews.
- [x] Cart, guest and signed-in.
- [x] Checkout.
- [x] Order success, list, detail, cancel, return, invoice.
- [x] Wishlist.
- [x] Coupons.
- [x] Support and static pages: privacy, data-deletion, 404.
- [x] Auth: signin, signup, OTP, forgot/reset, OAuth callback.
- [x] Profile, edit, addresses.

Admin:

- [x] Login.
- [x] Users and detail.
- [x] Categories.
- [x] Products list.
- [x] Product editor.
- [x] Inventory.
- [x] Reviews.
- [x] Coupons.
- [x] Orders and detail.
- [x] Returns.
- [x] Home page.

Cross-cutting:

- [x] Mobile at 390px.
- [x] Accessibility: keyboard, focus, aria.
- [x] Error states: offline, 500, 404.
- [x] Money math.
- [x] Auth and session edge cases.
- [x] Invoice PDF.
- [x] Performance.

Rules:

- Never place real orders or create real accounts for destructive checks in
  the dev DB; use clearly labelled disposable data or the local e2e stack.
- `docs/AUDIT-2026-12-12.md` stays the record of already-fixed findings; this
  section tracks the new pass only.

## 30. Reviewer follow-ups - 16 Dec 2026

Post-review pass after section 28. Five variant commits (`3589164`, `9d3c269`,
`23f5cac`, `0775306`, `97ea223`), the image-save fix (`1ca05e7`) and two
follow-ups (`671cbef`, `bd98b91`), pushed with the 16 Dec batch.

- [x] **Option colour hex.** Each option stores `colourHex` as lowercase
      `#rrggbb` or empty; anything else is a 400 with one message. The admin row
      has a colour picker plus a text field, and product detail prints a 14px
      swatch before the label when the hex is set.
- [x] **Option images.** An option holds up to ten images, uploaded three at a
      time to a saved option or removed one by `publicId`. A public id must
      belong to the product or to that same option. Removing an image unlinks
      the stored object only when no product image and no other option still
      references it.
- [x] **Admin option rows.** Saved rows upload and remove immediately; new rows
      queue files and send them after the save creates the option, matched by
      storage + colour. Saving always sends the full current list, so an
      immediate upload is never wiped. An empty list stores the product images.
- [x] **Error paths.** A failed object delete no longer turns a completed image
      removal into a 500; a failed upload discards the objects it already saved.
      Three tests added.
- [x] **Multi-option cards.** A card for a product with more than one option says
      **Choose options** and links to the product page; single-option cards keep
      the stepper.
- [x] **Back to a spent OTP page.** `/verify-otp` and `/reset-password` send a
      signed-in visitor home unless their own success screen is up, so Back
      cannot resurface a spent code form. A replayed OAuth code lands home when
      a session exists instead of showing a failure.

Verification: backend 112/112 in 12 files, frontend 46/46 in 11 files, lint
clean, e2e 5/5. CI green on `bd98b91` (run `49767811441`). Manual check on the
Galaxy S25 Ultra product: uploaded and removed option images, set Titanium /
`#8E8E93`, saved and reloaded, storefront swatch and option gallery correct; the
product was restored to its baseline afterwards.

## 31. Owner audit (§29) executed + fixes - 25-26 Dec 2026

The §29 section pass ran on disposable local stacks (Samverse untouched
during the audit): baseline at `86df6b3` was backend 114, frontend 46,
e2e 5/5 green. The pass produced 38 findings (A-01..A-38: 1 P0, 12 P1,
13 P2, 12 P3), each tagged Firefox/API/Service/Source-only in the audit
report kept with the working notes. Owner decisions applied: partial-cancel
discount retention kept (display fixed only), COD stays product-level and
is now enforced at checkout, guest merge never silently drops lines,
shipped orders are not cancellable (list action removed), invoice offered
on every order row, quick-add never silently picks an option, replay
revocation kept with a cross-tab refresh lock added.

Fixes are on local branch `fix/audit-g1-g8` (9 commits, not pushed yet):
`cfb46e0` + `033a122` G1 order/checkout integrity (exact cart claim,
whole quantities, availability+COD recheck, lossless merge, coupon and
invoice reconciliation, returns queue, undo guard, checkout address carry,
rejected-code handling); `4f74ce5` G2+G3 failed-load guards and honest
error/stale/empty states with retry; `40926db` G5 mobile admin drawer,
dialog focus/Escape everywhere, skip link, route titles/focus, target
sizes; `99b0ed2` reviewer follow-ups (resumable product-save dedupe,
dialog trap edges); `f9ff17e` G4 category search, effective-price
filter/sort, unique seed copy for all 51 products, returns/terms copy,
single cached home fetch; `9ef2f45` G6 visible admin dialog errors,
searchable category pickers, returns pagination, G7 OAuth provider links,
seed-admin session revocation, cross-tab refresh lock, production boot
env checks; `afec0b7` polish (resumable-save no longer wipes uploaded
option images, home cache reset on admin save, drawer focus, initial
rejected-code notice); `d236464` seed Wi-Fi typo.

Verification: backend 146/146, frontend 146/146 in 41 files, lint clean.
Whole-branch Firefox re-verification on a disposable stack: 13 checks
pass, polish rerun checks 10/12/15 pass live (invoice reconciles
31998 - 3999 cancelled - 100 coupon = 27899 due); the one logged FAIL
(#3) was a probe criterion bug — measured overlap was 0px², gap 12px.
Left open, non-blocking: production boot now requires all five `R2_*`
vars (confirm deployment sets them; no local-disk fallback in
production), alternate-address carry verified by unit test only (fixture
had one address), cross-tab lock verified for API availability only (no
live two-tab expiry race), axe-core/non-Firefox/native-text-zoom/load
timings untested, and a low-priority backlog (CategorySelect
Escape/outside-close, AdminCoupons raw ID chip past 20, RouteEffects
observer linger). A later full-test pass (commit `c41585f`) closed the
axe and reflow gaps: axe 0 critical / 0 serious / 0 moderate on the
seven audited routes (was 12 serious rules, 37 nodes), repo e2e 5/5,
Chromium and Edge key checks pass, live two-tab refresh race and
alternate-address carry pass, production boot with all env vars present
serves `/health`, and a proper 200% zoom check (640x400 viewport) shows
no horizontal overflow; frontend is now 151/151. Module 19 remains
deferred until the owner approves this branch and the improved site. A
later fresh full-codebase review found 17 further P1s (OTP/email-change/
OAuth hardening, in-transaction checkout re-verification, cart
concurrency, atomic guest merge, variant SKU/transaction, home-PUT
safety, session isolation) plus a P2 bundle (rate limiters, upload magic
bytes, validator types, block/delete cleanup, coupon expiry timezone,
admin UI edges); fixes landed as `b35e048`, `e41c21a`, `04bbe8f`,
`d9b44b6` and sign-off blocker fix `ce30765`, taking the suites to
backend 190/190 and frontend 196/196. Reviewer re-check of `ce30765`
closed every item: zero P0/P1 remain, branch ready to push on the
owner's go (production deploys must set all five `R2_*` env vars).

## 32. Walkthrough polish - 27-28 Dec 2026

Owner walkthrough feedback (15 items) plus independent audit on branch
`feat/walkthrough-polish` (from `fix/audit-g1-g8` at `8f1c32a`; local
commits only, not pushed):

- `a8d1335` Batch A: Facebook sign-in removed everywhere; AuthLayout first
  redesign; PhoneField (+91 prefix) on signup/profile/address/admin; password
  show/hide toggles wired. privacy.html and data-deletion.html updated.
- `8de2c69` Batch B+C: AddressForm, AddressModal, SettingsNav, EditProfile,
  Profile and Orders redesign; Header Offers rename + badges; Coupons heading
  "Offers & coupons"; Wishlist compact cards; ProductListing battery presets
  and tighter top gap.
- `99d9177` + `7bc074d` Batch D: colour variants end to end. Manifest
  `colours` expands to base storage rows x colours (MAX_VARIANTS 24), stock
  split; official Samsung India colour names + per-colour images (51
  products, 159 colour rows, 279 JPEGs, uploaded to R2). Storefront colour
  swatches, storage chips, OOS handling, gallery reset; admin swatch
  preview; ProductCard colour dots.
- Final pass (this commit): code-review findings fixed - admin base
  price/stock read-only and derived when more than one option; blank option
  stock refused (400 "Stock is required"); legacy variant:null cart lines
  matched as the default option and upgraded beside new colour lines; SKU
  collisions from punctuation deduped; seedCatalog applies manifest price to
  single-option products; hash scrolling safe for non-selector hashes
  (#/foo); dead wishlist rating branch removed; clipboard failures no longer
  claim "Copied" (Coupons + PDP). AuthLayout v2 after AGY review: light
  editorial panel, halo locked behind product, quieter caption link, 34/40px
  headline, distinct trust chips (Cash on delivery / Saved addresses / Offers
  in cart), card lift shadow. Tests added: backend legacy cart + SKU
  punctuation + blank stock; frontend admin multi-option derived fields +
  blank stock, coupon clipboard failure, scrollToHash.

Verification: backend 201/201, frontend 230/230 in 53 files, lint clean,
build passes. Auth pages re-shot at 1366x768 and 390x844: 0 console errors,
0 horizontal overflow, hero loaded. Disposable walkthrough user
`walkthrough@samverse.test` and its cart/tokens deleted from the dev DB.
Skipped: push to remote and deployment (Module 20 is the first deploy).

Live browser click-through (29 Dec 2026, Patchright Chrome, dev servers,
disposable walkthrough@samverse.test, DB read after each step):
- Legacy `variant: null` cart line: qty +/-/remove work (stock checked at
  product level); PDP stepper on the default option upgrades the legacy
  line to the default variant (variant id persisted, qty 2).
- Variant line: stock cap shows "Only 2 left in stock" at stock 2; remove
  works. Found live: that notice stayed visible after removing the line or
  retrying. Fixed: Cart.jsx clears `notice` at the start of changeQty and
  drop; regression test in Cart.test.jsx.
- Non-default colour added beside legacy: legacy upgraded to default +
  second line; cart +/- and Remove hit only the right line (DB matched).
- Hash scroll: `/profile#addresses` and `/profile/edit#password` put the
  section at the 122px scroll margin; `#/not-a-selector` and `#/bad`
  render with scrollY 0 and no JS error.
Re-verified after the fix: frontend 231/231, lint clean, build passes.

Client-validation patch (29 Dec 2026, same branch, before owner check):
- New `frontend/src/utils/validation.js` mirrors backend rules/messages
  (email, password min 8 + upper/lower/digit, profile name >= 3 / no digits /
  optional 10-digit phone). Shared `passwordError`/`emailError` reused by
  SignUp and ResetPassword (no behavior change).
- Inline validation + field errors wired on SignIn (email required format,
  password required), ChangePassword (current password, new password rule,
  confirmation match), EditProfile and AdminUserDetail (name/phone),
  AdminCoupons (code 3-20 A-Z0-9-, value > 0, percent <= 100, non-negative
  minCartValue/maxDiscount, whole-number >= 1 maxUses/maxUsesPerUser, valid
  expiry date). Invalid submits no longer hit the API; server `errors`
  still map to fields.
- Tests: new SignIn.test.jsx + ChangePassword.test.jsx; extended
  EditProfile/AdminUserDetail/AdminCoupons tests (RED first, then GREEN).
  Frontend 243/243 in 55 files, lint clean, build passes. Backend unchanged.

Live re-verification (29 Dec 2026, Playwright Firefox 1366x768, dev servers,
disposable walkthrough@samverse.test): 17/17 checks passed, 0 console/page
errors, 0 horizontal overflow. All 5 forms block invalid submits with no
API call and save when valid (admin coupon created then deleted); SignUp
validation unaffected. `/profile` cold reload 401s confirmed expected:
access token is memory-only, each request 401s then axios refreshes once
(`/user/auth/refresh` 200) and retries to 200 - no code change needed.
Cleanup: QA968528 coupon, walkthrough user + cart + 9 refresh tokens
deleted; ports 5000/5173 freed.

Next: owner review -> approve -> push branch -> Module 20 (deploy).

## 33. Owner walkthrough fixes - 29 Dec 2026

Same branch `feat/walkthrough-polish`, local commit only (not pushed).
Owner feedback plus audit against Module 16-19 docs.

- Reverted AuthLayout to the dark navy split panel (`1de40e4^`); hero
  descriptions for Galaxy S24 Ultra / S25 Ultra shortened in the manifest and
  reseeded in Atlas (`npm run seed:catalog -- galaxy-s24-ultra galaxy-s25-ultra`);
  descriptions stay unique per category (catalog test).
- Names: letters and spaces only (`\p{L}`), digits rejected with "Name cannot
  contain numbers", symbols with "Name can contain only letters and spaces"
  in backend register/profile/address validators and frontend SignUp,
  EditProfile, AddressForm.
- Reviews "Invalid id": orphan reviews (deleted user) no longer put `"null"`
  into the Order ObjectId query; live `/products/:id/reviews` for S24 Ultra
  and S23 FE returns 200 with guest fallback. The 2 orphan rejected rows in
  Atlas were left untouched.
- Offers: PDP offer card no longer has Copy buttons, lists codes + single
  coupon note; backend enforces one coupon (400 `Only one coupon can be
  applied at a time`), listApplicable offers replacements; Cart/Checkout
  applying a code replaces the current one; URL codes sliced to 1.
- PDP specs accordion uses a rotated chevron in a circular badge with focus
  ring on summary.
- Header pincode popover: dialog semantics, digits-only input, inline states
  (empty, partial, leading zero, saved), aria-live/alert, 900ms auto-close.
- ProductCard stepper: compact SVG minus/plus, remove label at qty 1, live
  "in cart" count, stock/MAX_QTY cap disables plus.
- Module 16 gap: Facebook SSO restored (routes, oauthService Graph v26.0,
  user model enums, SsoButtons, .env.example, tests, docs). Also client
  validation for AdminSignIn and ChangeEmail.
- Running issue cause: `npm run dev 127.0.0.1` from frontend/ lets npm eat
  `--host` and passes `127.0.0.1` to Vite as project root -> every route 404.
  Correct: `npm run dev` or `npm run dev -- --host 127.0.0.1` (README noted).
  Restarted dev servers: backend :5000 and frontend :5173 both return 200.
- Tests: backend 202/202 (temp local mongod rs0), frontend 252/252 in 56
  files, lint clean, build passes. Live probes: reviews 200, Facebook route
  302 to v26.0 Graph, seeded descriptions returned by `/products`.

Skipped: full browser click-through of the reverted auth page and stepper,
Module 19 build (still deferred per section 32), push/deploy.

## 34. Storefront UX audit phases 1-5 - 29 Dec 2026

Same branch `feat/walkthrough-polish`, local commits only (not pushed, not
merged). Implemented AGY's audit order in revertible phase commits.

- Phase 1 `8bec32a` Require three images for product options: non-empty variant
  image override needs 3-10 images; empty falls back to product images.
  (Option minimum later relaxed to 1-10 in section 36; product gallery still
  requires 3-10.)
- Phase 2 `57fd824` Redesign auth pages and make Remember me real: dark navy
  AuthLayout and credential pages; unchecked Remember me = 1 day refresh token
  (cookie without maxAge), checked = long session; rotate keeps the flag; Google
  is the only SSO (Facebook removed from UI, routes, service, model, tests);
  OAuth returns to `next` via `oauth_next` cookie + safeNext.
- Phase 3 `e706659` Improve storefront error states and accessibility: error
  and status roles, form labels, retry states, listbox keyboard navigation,
  unsaved-changes cancel guard.
- Phase 4a `a46284f` Add mobile quick purchase bar and polish PDP and header
  a11y: mobile-only quick purchase region after scroll (inline row inert),
  PDP main image eager/fetchpriority high, lazy thumbnails, Stars role,
  breadcrumb aria-current; header icons aria-hidden, account menu
  aria-controls + Escape returns focus.
- Phase 4b `078624c` Share filter panel with a mobile draft drawer: shared
  FilterPanel, mobile dialog with draft state applied on Apply, focus trap,
  Escape returns focus, backdrop/resize close, body scroll lock; disjunctive
  facet test added (catalog already counted facets per group).
- Phase 4c `c4a4fdf` Add save-for-later, checkout pending total and polish:
  Cart save-for-later adds to Wishlist then removes the cart line (skips
  add-off if already wishlisted; guests get `/signin?next=/cart`); Checkout
  Place order shows the payable total, is disabled with aria-busy while
  pending and ignores re-entry; Hero image eager/high LCP; Cart, Checkout,
  Orders, OrderDetail images lazy/async; search/coupon/reason autocomplete
  off; tabular-nums on money and quantity displays.
- Phase 5 verification gate (this commit): mobile drawer scroll
  `overscroll-contain`, price filter autocomplete off, ellipsis loading labels
  (`Saving…`, `Placing your order…`).

Verification:
- Backend `npm test`: 212/212 pass (temp local mongod rs0 on 27017).
- Frontend `npx vitest run`: 285/285 in 57 files; `npm run lint` clean;
  `npm run build` passes.
- Browser (Firefox, 390x844 and 1440x900): 64/64 checks pass on a disposable
  local e2e stack (temp local `samverse_e2e` with seeded catalog and fixtures,
  API :5100 + Vite mode e2e :5174, torn down and DB dropped afterwards):
  Google-only sign-in + Remember me, hero LCP attrs, skip link/main landmark
  and route title, mobile filter drawer focus/Escape/focus return, desktop
  inline filters, PDP hero image, quick bar visible on mobile and hidden on
  desktop, cart lazy image/tabular-nums/save-for-later remove + wishlist,
  checkout total/pending disabled/re-entry guard/declined recovery, orders
  search attrs, no horizontal overflow, zero unexpected console errors.
- Atlas was unreachable during the gate: every connection failed with
  `0A000438 ssl3_read_bytes:tlsv1 alert internal error` (SSL alert 80) from
  the Atlas side, so dev API :5000 could not be restarted after checking; Vite
  :5173 was left running. Start `npm run dev` from backend/ once Atlas is
  reachable (its `predev` re-adds the current IP, which also changed).

Deferred/skipped: guest checkout (mitigated by `?next=` preservation),
Cart cross-sell, Module 19; push/merge.

## 35. Visual pass follow-up - 29 Dec 2026

Same branch `feat/walkthrough-polish`, local commits only (not pushed, not
merged).

- Atlas outage resolved: the SSL alert 80 was an access-list rejection for
  the laptop's current public IP, not a cluster fault. `scripts/atlas-allow-ip.ps1`
  added the IP; dev API :5000 (`npm run dev` from backend/) and Vite :5173 are
  serving again (`/health` 200, `/products` 200, `/api/products` proxy 200).
- Visual pass in Patchright (Chromium, 1440x900 and 390x844) against dev API
  and Atlas, using a disposable `visualpass@samverse.test` user:
  storefront Home, Products (filters + mobile drawer), PDP (gallery, variants,
  quick bar, reviews), Cart, Checkout (address, payment, review, placed a COD
  order), OrderSuccess, Orders, OrderDetail, Wishlist (empty + saved), Coupons,
  Support, Profile, Edit Profile, Sign Up, Sign In, Forgot password, 404,
  account menu, mobile search; admin Sign in, Home page, Users, User detail,
  Products, Edit product, New product, Inventory, Categories, Reviews, Coupons,
  Orders, Order detail, Returns, plus admin mobile nav drawer. Every page
  checked for horizontal overflow, broken images, and key copy; screenshots in
  `%TEMP%\opencode\Samverse-visual-pass`.
- Finding 1 (fixed `c7d2f73`): `/admin/home` at 390px had a 5px horizontal
  overflow because the sections grid (`grid gap-4 lg:grid-cols-2`) had an
  implicit auto column whose min-content was widened by product rows; adding
  `grid-cols-1` clamps the track (`minmax(0, 1fr)`).
- Finding 2 (fixed `c7d2f73`): PDP and Reviews header said "1 ratings" and
  "1 reviews"; both now use the singular for a count of 1.
- Left as-is: mobile filter drawer is `w-full max-w-sm` (384px) so a 6px
  backdrop sliver shows at 390px - intentional sheet peek, not changed.
  AdminCoupons table scrolls inside its `overflow-x-auto` wrapper (no page
  overflow).
- Verification: frontend `npx vitest run` 287/287 in 57 files (2 new tests),
  `npm run lint` clean, `npm run build` passes; live checks after fix:
  `/admin/home` 390 no overflow (track 343.2px), PDP "1 rating" and
  "5 / 5 · 1 review".
- Disposable pass data removed from Atlas: order `SV-1798539202229-113720`
  deleted with stock restored (product + variant +1), address, cart, refresh
  tokens and the temp user deleted; 8 users remain. Browser session logged out
  (admin + user scopes) and closed.

Deferred/skipped: guest checkout, Cart cross-sell, Module 19, push/merge.

## 36. Variant colour galleries + default-colour hero order - 29 Dec 2026

Same branch `feat/walkthrough-polish`, local commit only (not pushed, not
merged). Fixes Watch8 Graphite showing a white/silver watch and makes the
first product image the default colour's own hero.

- Root cause 1: `seedVariants.expandColourVariants` padded 1-2 colour photos
  up to 3 using the generic product gallery (other colours). It now keeps
  only the colour's own deduped images (max 10); empty stays empty.
- Root cause 2: `variantService.replaceVariants` copied `product.images`
  into any option saved with `images: []` (and new options / single-variant
  sync did the same via `applyProductFields`), freezing other colours'
  photos into the variant. Option images now store `[]`; the storefront
  falls back to product images at display time (ProductDetail/Cart already
  do). `ensureDefault` also starts empty instead of copying the gallery.
- Min-3 option image rule from `8bec32a` relaxed to 1-10 (or empty):
  removed `variant.minImages` from `messages.js` and the admin form check;
  product gallery still requires 3-10. Tests updated in
  `seedVariants.test.js`, `variants.test.js`, `AdminProductForm.test.jsx`.
- Manifest reordered: first colour = default colour for all 51 products;
  product hero + colour images lead with default-colour own photos (48/51
  products changed). Reseeded 51 manifest slugs into Atlas, then the 4
  zero-own products after the empty-list fix. Post-reseed audit: active
  products clean (no foreign images), `firstIsColour=true` for 48/51.
- Samsung press has no clean solo product shots for the 7 zero-own colours
  (tab-s8 graphite only family/eco; tab-s8-plus graphite/silver only
  family/eco; watch5 pink gold hands-on/lifestyle only; gear-iconx old
  low-res 2016 set), so the owner chose to remove those options instead of
  showing the fallback: `galaxy-tab-s8-256gb` Graphite + Pink Gold,
  `galaxy-tab-s8-plus-256gb` Graphite + Silver, `galaxy-watch5-40mm`
  Pink Gold, `gear-iconx` Black + White. Manifest `colours` lists drop
  them; reseed marked the old rows `unlisted` (SKU kept, hidden from the
  storefront). Every active colour option now has its own photos, and
  stock is re-split across the remaining colours:
  tab-s8 Silver (default, 6); tab-s8-plus Pink Gold (default, 5);
  watch5 Graphite (default, 7) + Silver (6); gear-iconx Blue (default, 8).
  No new colour-variant rows are referenced by carts or orders.
- Earlier step: `gear-iconx` Blue mapped to `gear-iconx-1.jpg` (blue
  earbuds). Tab S8 generics (`tab-s8-1/2`) were not mapped to Graphite:
  Samsung's own press filename labels them silver renders
  (`001_galaxytabs8_silver_front.jpg`).
- Gallery minimum: a colour option can still store 1-2 own photos, but
  `ProductDetail` pads the displayed gallery from product images (deduped,
  selected colour first, capped at 3) so every product page shows at least
  3 images. Every manifest product gallery has at least 3 distinct images
  (audit: 0 short galleries). Test: `ProductDetail.test.jsx` pads a short
  colour gallery to `1 / 3` and pages through to the third image.
- Verification: backend `npm test` 212/212; frontend `npx vitest run`
  288/288 in 57 files; `npm run lint` clean; `npm run build` passes. Live
  API check: watch8-40mm returns hero `seed-watch8-40mm-graphite-1.jpg`,
  Graphite 2 own photos, Silver 2 own photos; after the option removal,
  the 4 trimmed products return only their active colours, each with own
  photos and default hero matching its colour.

## 37. Post-merge audit fixes - 30 Dec 2026

Branch `fix/audit-findings` (9 commits) merged via PR #31 (`--merge`)
on 30 Dec 2026 07:42 UTC -> merge commit `5c59798`; branch deleted,
`main` synced; CI green (Backend, Frontend lint/tests/build, Browser e2e).
Triggered by the AGY complete project review plus money-path review and
3 local read-only audits; every fix was AGY-reviewed before commit
(report `%TEMP%\opencode\samverse-agy-full-review-cont.md`).

| # | Commit | Fix | AGY |
|---|---|---|---|
| 1 | `f650992` | Integer prices; wallet credit/debit throw on bad amounts; zero-total wallet orders skip debit | APPROVE |
| 2 | `854d18b` | Recoverable captured payments + attempts, live keys blocked without webhooks, simulator failure only from `created` | APPROVE |
| 3 | `7d37988` | `codEligible` blocks COD only | APPROVE |
| 4 | `3fb843f` | Partial-cancel COD amount due + invoice proration | APPROVE |
| 5 | `0122d3b` | OTP cooldown enforced on every issue path | APPROVE |
| 6 | `ef0913b` | `deleteUser` cascade + refuse while captured/processing attempts exist | APPROVE |
| 7 | `c853d6a` | Referral reward deferred to first paid order (`total > 0`) | APPROVE |
| 8 | `dd18221` | Product image updates limited to owned files; `codEligible` PATCH reset fixed | APPROVE |
| 9 | `25f1cf0` | Reports/dashboard exclude cancelled + returned lines; ledger shows order total/settled and conservation; dashboard sales = net realized | APPROVE |

Verification: backend 288/288, targeted frontend AdminReports +
AdminDashboard 9/9 (fix #7 Wallet + SignUp 8/8).

Accepted residual risks (updated in round 4): only the report
`netRealized` `max(settledShare, refundedAmount)` cap remains documented
(an ad-hoc refund on an active line below the settled share is absorbed);
referral reward clawback, legacy `returned`-order settlement and ledger
`activeRefunded` were fixed in round 4 (below).

### Round 2 (branch `fix/audit-round2`, off `main` @ `5c59798`; merged via PR #32 `--merge` on 30 Dec 2026 08:20 UTC -> `4b077bd`, branch deleted, `main` synced; CI green)

| # | Commit | Fix | AGY |
|---|---|---|---|
| 7 | `67d3751` | Date-only coupon expiry + offer live window resolve in storefront TZ (`REPORT_TZ`, default Asia/Kolkata) via shared `utils/zonedTime.js`; coupon end-of-day typo 23:59:55 -> 23:59:59.999 fixed | APPROVE |
| 11 | `424a76d` | `validateMiddleware` passes `req.body || {}` so missing body returns 400 instead of 500 | APPROVE |
| 12 | `685a47b` | `verifiedBuyer` excludes cancelled/returned orders and lines (`$elemMatch`); `toggleHelpful` atomic pipeline update | REJECT -> APPROVE |
| 13 | `e8bdfad` | `ACCOUNT_BLOCKED` code from `protect` + `tokenService.rotate` preserved by errorMiddleware; axios matches code, handles blocked renewals, redirects only from protected shopper paths | REJECT -> APPROVE |

Follow-up `542f6c2`: tests pin the `$elemMatch` mixed-line order and
item-level `returned` case in `reviews.test.js`, and pin default
Asia/Kolkata in expiry tests (`REPORT_TZ` saved/cleared/restored).

Verification: backend 299/299, frontend lint + 62 files / 345 tests,
targeted axios 7/7.

Still open: remaining full-review P2/P3 findings (indexes/unbounded reads
+ page clamps + PaymentAttempt TTL, security P2s, Cart/wishlist, admin
thumbnails/localStorage adminUser, P3 one-liners), Razorpay real test-mode
keys + verification, XLSX opened in Excel, cancel/return refund browser
e2e, visual pass for fixes #7-#9.
Module 20 has no RAW file yet.

### Round 3 (branch `fix/audit-round3`, off `main` @ `17c7ed8`; merged via PR #33 `--merge` on 30 Dec 2026 13:35 UTC -> `9bd05d1`; branch deleted, `main` synced; CI green on PR run `52760524056`, merge run `52761014276`, docs run `52761113427`)

Remaining P2/P3 cleanup, money-path hardening, extra e2e and doc counts.
AGY reviewed backend and frontend batches, both APPROVE after fixes.

| Commit | Fix | AGY |
|---|---|---|
| `191a707` | Remove finished R2/variant migration scripts + npm scripts, duplicate XLSX row helpers, dead `guestCartCount` | APPROVE |
| `df8772f` | Shared validator helpers (`validators/common.js`) and `parseZonedDate` reused by coupons/offers | APPROVE |
| `718e38d` | Compound indexes, PaymentAttempt 7-day partial TTL, deterministic home deal sort/limit, bounded list lookups, `distinct` verified-reviewer lookup, duplicate categories query removed | APPROVE |
| `bfd1414` | Login checks password before blocked message; per-shopper `moneyLimiter` on checkout-start routes (verify/cancel excluded); OAuth clear-cookie options; coupon city/state trim; clear `couponCodes` after checkout; zero-total paid refund; wishlist offer pricing + visibility | APPROVE |
| `ea41c0b` | Cart single mutation queue + mounted guards + best-effort badge refresh; checkout simulator Esc/focus + Retry + dead arg dropped; admin cross-tab session sync (`localStorage.clear()` included) + remount on admin switch; `assetUrl` raster-only data URLs; admin thumbnails via `assetUrl` | APPROVE |
| `a76d314` | E2E: wallet cancel refund, delivered return refund via admin approve, referral signup link, admin product COD toggle + resolved thumbnail | APPROVE |

Verification: backend 305/305, frontend lint + 62 files / 355 tests + build
clean, Playwright e2e 15/15 in 6 specs. XLSX exports generated from
`salesXlsx`/`ledgerXlsx` and converted to CSV by LibreOffice (content checked),
not opened in Excel desktop. Visual pass for fixes #7-#9 folded into e2e
(referral signup copy, admin product COD/thumbnail, admin dashboard/offers/reports).

Still open: Razorpay real test-mode keys + verification, Excel desktop open,
Module 20 (no RAW file yet). Manifest watch8 64GB storage is correct per
Samsung/GSMArena specs (not an anomaly).

### Round 4 (branch `fix/audit-round4`, off `main` @ `50eaf6e`; merged via PR #34 `--merge` on 31 Dec 2026 00:58 UTC -> `2b68f00`; docs `c0d2d7b`; test-flake fix PR #35 -> `dc7bddc`; branches deleted, `main` synced; CI green on PR runs `52874513708`, `52875941082`, merge run `52874807323`, main run `52876292266`)

Closed the six round-4 residuals under the zero-shortcuts bar. AGY: REJECT
(7 findings) -> fixed -> REJECT (2 gaps) -> fixed -> APPROVE; four follow-ups
also APPROVE.

| Area | Fix | AGY |
|---|---|---|
| Forgot password | Unknown and known emails return the same 200 body; reset mail dispatched after the response so SMTP timing cannot leak existence; failed background send deletes the undelivered code so retry is not stuck behind cooldown | REJECT -> APPROVE |
| Uploads | sharp re-encodes jpeg/png/webp (auto-orient, 40 MP input cap) stripping EXIF/GPS; undecodable -> 400 `imageType`, re-encoded >2 MB -> 400 `imageTooLarge`; test fixtures use real images | REJECT -> APPROVE |
| Referral clawback | Reward ledger rows store `orderRef` (trimmed, required); full refund debits the reward once inside the refund transaction; wallet balance may go negative to record the debt; Wallet UI shows reversal + negative balance | REJECT -> APPROVE |
| Reports | `SETTLED_STATUSES = cancelled + returned` used across active/settled items, ledger summary and topSales; legacy returned rows without `refundedAmount` no longer active; `netRealized` comment clarified | REJECT -> APPROVE |
| Rate limits | Mongo-backed TTL-indexed counters (shared across instances, survive restart), escaped prefix `resetAll`, expired-safe `get`, atomic upsert with E11000 retry; bypass only when `NODE_ENV=test` and `RATE_LIMIT_DISABLED=true` are both set (test env only) | REJECT -> APPROVE |
| Catalog | `effectivePriceExpr` compares sale, product offer and category offer (with `startsAt`/`endsAt` bounds) for sort and min/max filters; regression test covers live, expired and future offers | APPROVE |

Verification: backend 319/319 in 32 files; frontend 62 files / 357 tests +
`eslint src --max-warnings 0` + `npm run build`; Playwright e2e 15/15 in 6
specs with limiters active; zero `shortcut:` comments. The mail-failure
cleanup test now polls (bounded 2s) for the background delete instead of one
`setImmediate` (PR #35), fixing a CI-only race.

Still open: Razorpay real test-mode keys + verification, Excel desktop open,
Module 20 (no RAW file yet). Docs updated (counts, stale COD-only/wallet/
enumeration/in-memory-limiter statements).

### Round 5 (branch `feat/hardening-round5`, off `main` @ `63b02e7`; merged via PR #36 `--merge` on 31 Dec 2026 -> `abbe8f6`; branch deleted local+remote, `main` synced; CI green on PR run `52903613718`, merge run `52903846702`, docs run `52903953408`)

Hardening pass on the six user-approved AGY decisions. AGY: REJECT (P1-P3)
-> fixes -> APPROVE (5 pre-commit checks verified in code).

| Area | Change | AGY |
|---|---|---|
| Order ladder | `placed -> shipped -> out_for_delivery -> delivered` (`packed` removed; migration maps `pending`/`packed -> placed`, backfills `deliveredAt`); cancellable only from `placed`; one-step admin undo; undo blocked while a return is requested/approved | APPROVE |
| Access tokens | JWT `jti` + `tv`; `User.tokenVersion` + TTL `RevokedToken` deny-list; logout revokes presented access token; password change/reset bump `tokenVersion` and revoke refresh rows in one transaction; missing refresh cookie revokes all | APPROVE |
| Coupons | per-user cap concurrency confirmed closed via transaction conflict test (2 parallel orders, 1 pass / 1 fail) | APPROVE |
| Referral rewards | pending `ReferralReward` on first order with positive total (paid/COD/wallet); released after delivery + `RETURN_WINDOW_DAYS` (default 7) with no open return and positive `netRealized`; cancel frees offer slot atomically; post-release refund/cancel clawed back once; wallet shows pending; scoped lazy release + hourly sweep (limit 500, in-flight guard) | APPROVE |
| Reports | `netRealized` formula documented and kept in lockstep with `utils/orderAmounts.js`; zero-subtotal guard + regression test | APPROVE |
| Boot/storage | Mongo fail-closed limiter kept; `STORAGE_DRIVER=r2\|local`, prod defaults r2 and fails fast on missing/whitespace `R2_*`; explicit local warns; `RETURN_WINDOW_DAYS` whole number >= 0 | APPROVE |

Verification: backend 342/342 in 32 files; frontend 62 files / 362 tests +
`eslint src --max-warnings 0` + `npm run build`; Playwright e2e 15/15 in 6 specs.

Razorpay Test Mode (31 Dec 2026, after merge, docs-only verification; AGY
sign-off: happy-path card capture + HMAC verification, no code changes):
owner supplied test keys into `backend/.env` (gitignored; `PAYMENT_SIMULATOR`
removed; secret not in git/docs). Storefront checkout through Patchright
Chrome: attempt `PAY-1798694969238-B267B7` (`mode: test`) created real gateway
order `order_UIXSpzqPWL6YKc` for Rs 7,499; official Indian test card
`4100 2800 0000 1007` -> mock bank Success -> `pay_UIXaLZTPkeJhnt` captured
(Razorpay API: order paid, amount_paid 749900); frontend posted the real
signature to `/user/payments/razorpay/verify`, backend placed order
`SV-1798694969238-3FF325` (`placed`, `razorpay`, `paid`) and marked the
attempt `paid`. Scope caveat: happy-path Test Mode card capture only - real
refunds, declines/modal-close, UPI/netbanking and wallet split were not run,
and live keys stay blocked until webhook reconciliation exists. The current
dev machine IP was added via `scripts/atlas-allow-ip.ps1` (Cloudflare WARP
egress rotates; entries remain).

Module 1-19 closeout (31 Dec 2026, after AGY scope ruling - webhook
reconciliation deferred to Module 20):
- Excel desktop open: generated fresh sales + ledger XLSX exports from
  current code against a disposable local test DB (`samverse_xlsx_check`, 3
  seeded orders, Dec 2026 range) and opened both read-only in Excel desktop
  via COM (`EXCEL.EXE`). Sales "Sales Report" 22 rows x 11 cols with Net
  realized Rs 22,397; ledger "Ledger Book" 16 rows x 13 cols; scans of used
  ranges found zero matches for the four checked formula-error tokens
  (`#REF!`, `#VALUE!`, `#NAME?`, `#N/A`); no repair prompt; workbooks closed
  and Excel quit with no Excel process left running.
- Cancel -> wallet refund: `POST /user/orders/SV-1798694969238-3FF325/cancel`
  on the Razorpay-paid test order returned 200; order `cancelled`,
  `paymentStatus: refunded`, `refundedAmount: 7499`; line `cancelled` with
  stock restored (product 19 -> 20, variant 9 -> 10); wallet credited
  Rs 7,499 (one `WalletTransaction`, key
  `refund:SV-1798694969238-3FF325:7499`, `balanceAfter: 7499`); repeat
  cancel returned 409 "This order can no longer be cancelled" with no double
  credit or extra stock. This is Samverse's wallet-credit refund path, not a
  Razorpay Refund API call (the app does not call the gateway refund
  endpoint; the Razorpay test payment remains test history there).
- Disposable fixture cleanup: backed up matched docs to temp JSON
  (`samverse-razorpay-fixture-backup.json`) then deleted only rows tied to
  the disposable Razorpay-check test user (id
  `6b35e79d7063438543c1898d`): 1 user, 1 address, 1 cart, 1 order, 1 payment
  attempt, 1 wallet transaction, 4 refresh tokens. Post-cleanup scan across
  all collections found 0 leftover references; users 9 -> 8; product stock
  20 and variant stock 10. Razorpay test history was left in place (no
  gateway API to delete test history). Temporary Atlas IP entries (31
  `dev YYYY-MM-DD` single-IP rows added 16 Dec - 2 Jan by
  `scripts/atlas-allow-ip.ps1`) were deleted 2 Jan 2027 via the Atlas Admin
  API; access list is empty.
- Not exercised: real Razorpay refunds (no gateway Refund API integration),
  gateway decline/modal-close recovery beyond simulator tests, UPI/netbanking,
  and wallet split. Live keys remain fail-closed in
  `paymentService.getConfig`.

### Round 6 (post-M19 audit fixes, off `main` @ `c263d93`; 31 Dec 2026)

Full-repo audit after Module 1-19 closeout; no P0/P1 in reviewed scope. AGY
calibrated the findings from code excerpts (no repo access): `TRUST_PROXY`
raised to pre-live gate, refresh bucket understated, CORS low/non-exploitable
today.

- Trust proxy: parser accepts only empty/`0` (direct) or a positive whole hop
  count; `true`/other values fail boot instead of trusting client-supplied
  `X-Forwarded-For`. `.env.example`, `CD-PROPOSAL.md` and `PROJECT-GUIDE.md`
  now say `TRUST_PROXY=1` behind one tunnel/nginx, `0` direct. Express binds
  to `127.0.0.1` only.
- Rate limits: `/refresh` moved off the shared 50/15 min auth bucket to a
  token-hash bucket (120/15 min) with IP fallback for missing/malformed
  cookies plus a 600/15 min IP ceiling; admin login has its own per-IP+account
  bucket (10/15 min) behind a 30/15 min per-IP cap (added after AGY review,
  which flagged the removed shared IP ceiling); PIN lookup has a per-user
  bucket (30/15 min). Auth limiter stays on credentials/OTP/credential-change
  routes.
- PIN service: bounded 500-entry LRU cache (24 h positive TTL, 5 min negative
  TTL) + in-flight dedupe; directory outages (502) are not cached. Route uses
  the per-user `pinLimiter`.
- CORS: `http://localhost:5173` is allowed only when `NODE_ENV !== "production"`;
  empty allowed-origin list passes `false` instead of `true`.
- Docs: stale `NotAvailable.jsx` references replaced with the current toast +
  `/products` redirect behavior (PROJECT-GUIDE, STUDY-NOTES, M18-PLAN);
  `.env.example` header no longer claims every value is required.

Verification: backend 352/352 in 32 files; Playwright e2e 15/15 in 6 specs
(limiters active); production CORS spot-check returned no ACAO for
`http://localhost:5173` and the expected origin for `FRONTEND_URL`; frontend
untouched (Round 5 62 files / 362 tests). No schema/data changes. Pushed to
`origin/main` as `f0a23be`; CI run 52938017414 green (all three jobs).

## Module 20 / Pre-Live Gate

Before deploying or enabling live Razorpay keys (`rzp_live_...` is refused by
`paymentService.getConfig`):
- Add a raw-body HMAC-SHA256 verified Razorpay webhook endpoint using
  `RAZORPAY_WEBHOOK_SECRET` (Express JSON parser ordering matters).
- Handle `payment.captured` (and refund events) idempotently through the same
  finalize path as `/verify`, covering dropped `/verify` responses and
  cart/stock drift.
- Decide whether to call the Razorpay Refund API (refunds currently only
  credit the wallet ledger).
- Add tests for webhook signatures, replay/idempotency and live-mode gating.
- If the host is a PaaS (Fly/Render) rather than lap801 + a same-host tunnel or
  nginx, revisit the `127.0.0.1` listen bind in `server.js`; it currently only
  accepts local connections.

Module 20 has no RAW file yet; deployment/CD is untouched.
