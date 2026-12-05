# Module 17 — data model

Decided 5 Dec 2026 from `FromHub/Module 17/Learnings/Mentoring-2026-12-02.md`.
Anything not decided there is marked OPEN. This file is the build contract for
the M17 models, routes and admin screens.

## Conventions

- Every collection uses `timestamps: true`. `createdAt` drives the newest-first
  admin tables, matching the existing `User` model.
- One `status: "active" | "unlisted" | "deleted"` field replaces the old pair of
  booleans. User-facing queries only include `active`. Both `unlisted` and
  `deleted` hide the item from listings and leave a direct link showing the
  details with every buying action disabled. Only `deleted` rows appear in the
  admin Deleted view with restore. Blocked and unlisted are the same state (Q2).
- Every image is `{ url, publicId }` and `publicId` is the R2 delete key. Crop
  and resize happen in the browser before upload. 3–10 images, first is primary,
  reordering supported. The backend enforces every rule, not just React.
- Prices: `mrp` is the struck-through MRP, `price` is the selling/offer price,
  and the discount percentage is derived at read time — never stored. Festival
  offers use these fields and apply to everyone. Coupons are separate.
- All validation lives in `backend/src/validators/` and is called by controllers.

## Categories

| Field | Type | Notes |
| --- | --- | --- |
| `name` | String | required, trimmed; reject a duplicate ignoring case in the service |
| `slug` | String | lowercase, unique |
| `isSystem` | Boolean | default `false`; the seeded Uncategorized row has `true` and cannot be deleted or renamed |
| `status` | enum `active` / `unlisted` / `deleted` | default `active`; Delete writes `deleted`, restore writes `active` |
| `createdAt`, `updatedAt` | Date | automatic |

Deleting a category reassigns its products to Uncategorized instead of
cascading or blocking. `Uncategorized` is seeded once with
`npm run seed:categories` (from `backend/`) and is not deletable.

## Products

| Field | Type | Notes |
| --- | --- | --- |
| `name`, `slug`, `description` | String | `slug` lowercase unique |
| `brand` | String | used in admin display; not a listing filter for now |
| `category` | ObjectId → Category | required; falls back to Uncategorized |
| `images` | array of `{ url, publicId }` | 3–10, first is primary, reorder by array index |
| `mrp`, `price` | Number | `price` must be ≤ `mrp`; derived discount shown in UI |
| `stock` | Number | min 0; out-of-stock disables buying actions |
| `highlights` | [String] | product highlights |
| `rating` | `{ average, count }` | derived from approved reviews; denormalised for sorting |
| `status` | enum `active` / `unlisted` / `deleted` | default `active`; one field for soft delete and visibility |
| `createdAt`, `updatedAt` | Date | automatic |

Listing query: `status: "active"`, combined search (name
only), sort (price ↑↓, A–Z, Z–A), filters (category, price range), pagination.

## Coupons

| Field | Type | Notes |
| --- | --- | --- |
| `code` | String | uppercase, unique, required |
| `description` | String | shown by the "Coupons" button |
| `type` | enum `flat` / `percent` | both supported |
| `value` | Number | rupees or percent, depending on `type` |
| `maxDiscount` | Number \| null | cap on the computed discount |
| `minCartValue` | Number | default 0 |
| `expiresAt` | Date \| null | null = no expiry |
| `maxUses` | Number \| null | global use limit |
| `maxUsesPerUser` | Number \| null | per-user limit |
| `usedCount` | Number | default 0, incremented on use |
| `scope` | enum `all` / `category` / `product` | |
| `categoryIds`, `productIds` | [ObjectId] | used only when scope requires them |
| `eligibleCities`, `eligibleStates` | [String] | empty = everyone; matched against the **selected delivery address** |
| `stackGroup` | enum `catalog` / `payment` / `category` | at most one code per group per order |
| `isActive` | Boolean | default `true` |
| `createdBy` | ObjectId → User | admin who created it |
| `createdAt`, `updatedAt` | Date | automatic |

Checkout needs at least one saved address. Coupon eligibility uses the address
selected for that order, not the profile. If the address changes after a coupon
was applied, the discount is recalculated.

Every discount is computed against the same pre-coupon subtotal, summed, then
capped once globally. That avoids an ordering question between flat and percent.

## CouponUses

| Field | Type | Notes |
| --- | --- | --- |
| `coupon` | ObjectId → Coupon | |
| `user` | ObjectId → User | |
| `orderRef` | String | dummy-checkout reference |
| `createdAt` | Date | automatic |

Used to enforce `maxUses` and `maxUsesPerUser` without an unbounded array on
the coupon.

Coupon endpoints:

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/products/coupons` | public | live, unexpired codes for the Coupons button |
| GET | `/admin/coupons` | admin | all codes, search by code, 10 per page |
| POST | `/admin/coupons` | admin | create |
| PATCH | `/admin/coupons/:id` | admin | edit |
| PATCH | `/admin/coupons/:id/toggle` | admin | enable / disable |
| POST | `/user/coupons/quote` | user | price the cart against codes and address |
| POST | `/user/checkout` | user | demo order: stock down, coupon uses, cart cleared |

Every discount is computed on the pre-coupon subtotal of the lines the coupon
covers, capped by `maxDiscount`, then all discounts are summed and capped at the
subtotal. Codes in the same `stackGroup` are exclusive; rejected codes are
returned with a reason instead of failing the whole quote. City/state rules use
the delivery address passed with the quote, and checkout requires a saved
address. Product-level MRP cuts are separate and need no code.

## Reviews

| Field | Type | Notes |
| --- | --- | --- |
| `product` | ObjectId → Product | one review per user per product (unique pair) |
| `user` | ObjectId → User | |
| `rating` | Number | 1–5 |
| `title`, `body` | String | |
| `status` | enum `pending` / `approved` / `rejected` | admin moderates; only approved reviews count toward `rating` |
| `createdAt`, `updatedAt` | Date | automatic |

Review endpoints:

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/products/:id/reviews` | public | approved reviews only |
| POST | `/user/reviews/:id` | user | submit, starts as `pending` |
| GET | `/admin/reviews?status=` | admin | moderation queue, 10 per page |
| PATCH | `/admin/reviews/:id/approve` | admin | publish and recalculate rating |
| PATCH | `/admin/reviews/:id/reject` | admin | hide and recalculate rating |

`rating.average` and `rating.count` on Product come from an aggregate over
approved reviews, recomputed on every moderation decision. One review per user
per product is enforced by a unique index on the pair.

## Changes to existing collections

- `User.wishlist: [ObjectId → Product]` — toggle endpoint plus a page. Adding a
  product to the cart removes it from this array.
- `Address.state: String` — new field. Existing rows need a backfill or the
  field stays null until the user re-saves the address.
- `User.cart: [{ product, quantity }]` — server-side cart for logged-in users.
  Guests keep a localStorage cart that is merged into this array at login.
  Quantity is capped at `min(stock, 10)`; quantity 0 removes the line. Unlisted
  and deleted products are rejected on add and shown as unavailable in the cart.
- `cartService` endpoints (all behind `protect`):

  | Method | Path | Purpose |
  | --- | --- | --- |
  | GET | `/user/cart` | items, count, subtotal of available lines |
  | POST | `/user/cart/merge` | merge the guest cart at login |
  | POST | `/user/cart/:id` | add or merge a quantity |
  | PATCH | `/user/cart/:id` | set a quantity (0 removes) |
  | DELETE | `/user/cart/:id` | remove a line |
  | GET | `/user/wishlist` | saved products |
  | POST | `/user/wishlist/:id` | toggle saved state |
  | DELETE | `/user/wishlist/:id` | remove |

  Adding to the cart clears the same product from the wishlist. Guest items are
  merged from `frontend/src/api/cart.js` on every successful login path.

## Open items

None block the models. Before the storefront UI:

1. Address validator API — `PENDING.md` #5.
2. Reference-driven UX from PENDING #1: price filter control, category filter
   control, image zoom behaviour, and confirmation of the soft-delete view.
