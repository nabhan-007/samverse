# Samverse: M17 pendings and Module 18 plan

Written 9 Dec 2026. Confirmed by Nabhan 11 Dec 2026, decisions 1 to 7 as
recommended, no overrides.

**Base:** `week-2` @ `2b65aab`, `main` @ `aa65644` as of 11 Dec.

**Branches:** Phase 0 on `week-2`. Module 18 on `week-3`, cut from `main`
after Phase 0 merges. Never cut `week-3` from `week-2`.

## Gate

- [x] Nabhan forks this chat (11 Dec, "Module 18" chat).
- [x] Nabhan confirms the decisions below, or overrides them (11 Dec, all
      seven as recommended, no overrides).
- [x] Phase 0 is closed, verified, and merged to `main` (11 Dec).
- [x] Every PENDING.md item marked "before Module 18" below is closed
      (#9, #8, #5, #15, #10), plus every "after" item done ahead of time
      (#1, #2, #13, #18, #20) and #22 refresh tokens (11 Dec).
- [x] Only then: merge `week-2` to `main`, create `week-3` from `main`, and
      start Phase 1. (11 Dec: merge `ef8da21`, branch `week-3` cut.)

Remaining backlog: #23 "remove unwanted files and folders" only. It touches no
cart, price, address or order code, so it can land on `main` after Module 18.

## PENDING.md backlog gate

Nabhan's instruction: finish Phase 0 and every PENDING.md item that must land
before Module 18. The split:

### Before Module 18 (touches cart, price, address or order foundations)

| PENDING | Why it comes first |
|---|---|
| #9 Variants | Cart lines and order lines need `variantId` before order screens are built |
| #8 Product-wise discount | The effective price must be stored on the order line from day one |
| #5 Address state | Checkout needs the state field saved so state coupons can match |
| #15 and #10 Transaction hardening | Cancel and return move stock; the same atomicity rules apply |

### After Module 18 (independent polish, no schema coupling)

| PENDING | Why it can wait |
|---|---|
| #1 Research references | Documentation only |
| #2 UI/UX skills audit | Agent tooling, not the app |
| #13 Home reorder screen | Optional admin convenience |
| #18 Logo loader | Polish idea, not scheduled |
| #20 Not-taken items | Hero carousel, Brands collection, dashboard widgets |

Already complete or no code left: #3, #6, #12, #14, #16, #17, #19, and the
cart/wishlist wiring section. Every row in both tables above is now closed
except #23, which stays out of the gate. If any of those must land before
Module 18 anyway, say so before Phase 1 starts.

## Phase 0.5: PENDING.md blockers before Module 18

Detailed task breakdown is written when Phase 0 closes, because variants and
discounts change the order schema that Phase 1 builds on. Order of work:

1. Variants (#9): `Variant` collection, one default variant per existing product,
   cart line `variantId`, detail picker, lowest-price listing.
2. Product-wise discount (#8): effective price on listing, detail, cart and
   order line; coupon stacking guard.
3. Address state (#5): save the India Post state in the address form, verify
   city/state coupons end to end.
4. Transaction hardening (#15, #10): unique index on coupon + user + orderRef,
   atomic claim for per-user coupon limits. Done 10 Dec: MongoDB moved to an
   Atlas M0 replica set and checkout's stock, coupon and order writes run in one
   `session.withTransaction`, replacing the compensating rollback.

Each item gets the same treatment as Phase 0: tests first where the server owns
the rule, headful verification, one commit per task.

## Phase 0: M17 review pendings

All 11 pendings live in `FromHub/Module 17/Exam/EXAM.md`. Work happens on
`week-2`, one commit per task, then a squash merge to `main`.

### Task 0.1: Product form validation

Closes pendings 1, 2, 3, 4.

**Files:**
- Modify: `frontend/package.json` (add `react-hook-form`)
- Modify: `frontend/src/pages/admin/AdminProducts.jsx`
- Modify: `backend/src/validators/productValidator.js`
- Create: `backend/tests/product-validator.test.js`

**Rules:**
- Name: 2 to 80 characters. Reject `<>{}[]/\|@#$%^*_=~` and control
  characters. Allow letters, numbers, spaces, `- & + ( ) . ,`.
- MRP: finite number, greater than 0.
- Selling price: finite number, greater than 0, less than or equal to MRP.
- Stock: integer, 0 or more.
- Specs: RAM and storage are positive integers. Display size may be decimal.
- Errors render beside each field. No HTML `min`/`max` attributes remain as
  the validation mechanism; use `inputMode` for keyboards only.
- Server returns `{ errors: { field: message } }` and the form maps it back.

**Acceptance:** invalid values show field errors and never reach the API.
Valid values save. Unit tests cover every rule and the price/MRP boundary.

### Task 0.2: Category page error

Closes pending 5. Diagnose first, do not guess.

Reproduce on `/products?category=<slug>` and capture the browser console,
network response, and backend log. The likely owners are the category filter
query, the facet counts, or the empty state. Fix the root cause in that layer.

**Acceptance:** every category page loads with no console error, facets match
the result count, pagination works, and an empty category shows the empty
state rather than an error.

### Task 0.3: Wishlist page and move-to-cart

Closes pending 6 and M18 a.i to a.iii.

**Files:** `frontend/src/pages/Wishlist.jsx`, wishlist API helper.

- Upgrade the cards: image, name, price, MRP strike-through, stock state,
  Add to cart, Remove.
- `moveToCart` must call the remove endpoint after a successful cart add, not
  only filter local state.
- Buttons stay on listing cards and product detail.

**Acceptance:** moving to cart removes the row on screen and from the server
after refresh. Empty state offers Continue shopping.

### Task 0.4: Stock-limit notices

Closes pending 7.

**Files:** `frontend/src/context/ShopContext.jsx`, product card, product
detail, cart page.

Replace silent failures on the plus stepper with one visible notice carrying
the server message. At the stock limit the count does not change and the
notice says how many are available.

**Acceptance:** clicking plus at the limit on card, detail, and cart shows the
message every time, with no console error and no optimistic count change.

### Task 0.5: Not Available page

Closes pending 9.

**Files:** `backend/src/services/productService.js`, product detail controller,
`frontend/src/pages/ProductDetail.jsx`, new `frontend/src/pages/NotAvailable.jsx`.

The detail endpoint distinguishes `unlisted` from missing/deleted:
- unlisted: 409 with `code: "PRODUCT_UNAVAILABLE"`
- deleted/missing: 404

The frontend renders Not Available with the product name when known, a
Continue shopping button, and no purchase controls.

**Acceptance:** a product toggled to Unlisted in admin shows Not Available at
its URL. A deleted product still shows 404.

### Task 0.6: Admin 404

Closes pending 10.

**File:** `frontend/src/App.jsx`.

Replace the admin wildcard redirect with the existing NotFound page inside the
admin shell, so an invalid admin URL renders 404 instead of the users list.

**Acceptance:** `/admin/nonsense` shows 404; valid admin routes unchanged.

### Task 0.7: Block Category

Closes pending 11.

`Category.status` already has `unlisted`. The work is semantics and UI.

**Files:** `frontend/src/pages/admin/AdminCategories.jsx`,
`backend/src/services/categoryService.js`, `backend/src/services/productService.js`,
storefront category queries.

- Admin label: Blocked (`status: "unlisted"`), with Block and Unblock actions.
- Blocked category disappears from header nav, category tiles, listing filters,
  and facet counts.
- Products in a blocked category leave the storefront listing and show Not
  Available on direct detail URLs.
- Admin still sees the category and its products.
- Deleted stays soft delete with Restore.

**Acceptance:** block Phones, confirm Phones and its products vanish from the
storefront, direct product URL shows Not Available, admin still lists both,
unblock restores everything.

### Task 0.8: Stock decrement proof

Closes pending 8. Expected: no production code change.

Add or extend a test proving add-to-cart, quantity change, and removing from
cart never touch `Product.stock`, and only a successful checkout decrements it.

**Acceptance:** test fails if stock is decremented before order creation.

### Phase 0 close

- `cd backend && npm test` green.
- `cd frontend && npm run lint && npm run build` green.
- Headful pass on storefront and admin at desktop and mobile widths.
- Squash `week-2` to one commit per task, merge to `main`, push both.
- Update `PENDING.md` with what closed.

## Phase 1: Checkout and order foundation

Branch `week-3` from `main`.

### Task 1.1: Order model

**Files:** `backend/src/models/orderModel.js`, `backend/src/services/couponService.js`,
new `backend/src/services/orderService.js`, migration script.

Add:
- `status`: `placed | shipped | out_for_delivery | delivered | cancelled | returned`
  (decision 7, confirmed 11 Dec; revised 31 Dec 2026: `packed` removed and
  `out_for_delivery` added; legacy `pending`/`packed` rows migrate to `placed`).
- `paymentMethod`: `cod` only for now.
- Per item: `status` (`active | cancelled | return_requested | returned`),
  `cancelReason`, `returnReason`, `returnStatus` (`none | requested | approved | rejected`),
  `stockRestored` boolean.
- `statusHistory: [{ status, at, by }]`.
- `deliveredAt`, `cancelledAt`.

Keep `orderRef` as the public order ID. Migrate existing orders to
`status: "placed"`, `paymentMethod: "cod"`, every item `active`.

**Acceptance:** existing order loads, new fields default correctly, migration
is idempotent.

### Task 1.2: Checkout page

**Files:** new `frontend/src/pages/Checkout.jsx`, `frontend/src/App.jsx`,
`frontend/src/pages/Cart.jsx`, `frontend/src/api/cart.js`, address components.

Route `/checkout`:
- Signed-out: redirect to sign in with return path.
- Empty cart: redirect to cart with a notice.
- Address list with default preselected, Add and Edit inline.
- No address: block placing the order until one is saved.
- Item rows: image, name, quantity, line total.
- Breakup: subtotal, coupon savings, shipping (free), total. Taxes are
  included, shown as a line, not added.
- Coupon box reuses the existing quote and applicable endpoints.
- Payment: Cash on delivery only, with an explicit "Pay on delivery" line.
- Place order calls the existing `POST /user/checkout` with `paymentMethod`.

Cart page: replace the inline demo-order block with a Proceed to checkout
button. Buy Now goes to checkout with that item. Keep the quote engine.

**Acceptance:** a signed-in user with an address places a COD order from
`/checkout`; cart clears; order persists with `paymentMethod: "cod"`; no stock
moves before success.

### Task 1.3: Order success page

**Files:** new `frontend/src/pages/OrderSuccess.jsx`, `frontend/src/App.jsx`.

Route `/order-success/:orderRef`:
- Thank-you statement, inline SVG illustration, order reference, total, COD line.
- Buttons: View order details, Continue shopping.
- Refresh-safe through `GET /user/orders/:orderRef`.

**Acceptance:** reload keeps the page and data; another user's ref returns 404.

## Phase 2: User order management

### Task 2.1: Order list and search

**Files:** new `frontend/src/pages/Orders.jsx`, `backend/src/services/orderService.js`,
`backend/src/controllers/orderController.js`, `backend/src/routes/userRoutes.js`.

- `GET /user/orders?search=&page=&limit=` returns newest first.
- Row: order ref, date, status, item thumbnails, total.
- Search by order ref, case-insensitive partial match.
- Pagination and empty state with Continue shopping.

**Acceptance:** search finds by partial ref, clears, paginates, and never
returns another user's orders.

### Task 2.2: Order detail

**Files:** new `frontend/src/pages/OrderDetail.jsx`, existing
`GET /user/orders/:orderRef`.

Items with price and quantity, delivery address, breakup, status timeline,
invoice button, cancel and return controls per the rules below.

**Acceptance:** refresh-safe, owner-only, status changes appear after reload.

### Task 2.3: Cancel order or items

**Files:** `orderService.js`, `orderController.js`, `OrderDetail.jsx`,
`backend/tests/orders.test.js`.

- Allowed while `placed` only, not once `shipped` or later.
- Whole order or selected items. Reason optional.
- On cancel: increment stock once per item, guarded by `stockRestored`.
- If every item is cancelled, order status becomes `cancelled`.
- Write the transition to `statusHistory`.

**Acceptance:** cancelling one item restores only that item's stock; cancelling
twice does not double-restore; a delivered order cannot be cancelled.

### Task 2.4: Returns

**Files:** same as 2.3.

- Only after `delivered` and within `RETURN_WINDOW_DAYS` (default 7) of
  `deliveredAt`, per item.
- Reason mandatory, minimum 10 characters.
- Item becomes `return_requested`. Admin approves or rejects.
- Approve: item `returned`, stock increments once. Reject: item `active`,
  reason kept for history.

**Acceptance:** return without a reason is rejected client and server side; a
non-delivered item cannot be returned; approval restores stock once.

### Task 2.5: Invoice PDF

**Files:** `backend/package.json` (add `pdfkit`), new
`backend/src/utils/invoice.js`, `orderController.js`, `OrderDetail.jsx`,
`backend/tests/orders.test.js`.

`GET /user/orders/:orderRef/invoice` streams a PDF: Samverse header, order ref,
date, customer, address, item table, discounts, total, COD note. Owner only.
No brand field. No backstage text.

**Acceptance:** response starts with `%PDF`, has a filename, and a second user
gets 404. Button downloads the file.

## Phase 3: Admin orders and inventory

### Task 3.1: Admin order list

**Files:** new `frontend/src/pages/admin/AdminOrders.jsx`, `frontend/src/App.jsx`,
`backend/src/services/adminService.js` or `orderService.js`,
`backend/src/routes/adminRoutes.js`.

- Newest first. Columns: order ref, date, user name and email, total, status,
  View details.
- Search by ref or user email. Status filter. Sort by date or total.
- Clear filters control. Server-side pagination.

**Acceptance:** every filter combination returns matching counts, clear resets
all, page 2 keeps filters.

### Task 3.2: Admin order detail and status flow

**Files:** new `frontend/src/pages/admin/AdminOrderDetail.jsx`,
`orderService.js`, `adminRoutes.js`.

- Full order, user, address, items, totals, history.
- Allowed transitions: `placed -> shipped -> out_for_delivery -> delivered`,
  plus a one-step undo (`shipped -> placed`, `out_for_delivery -> shipped`,
  `delivered -> out_for_delivery`). `cancelled` is allowed from `placed` only.
  `returned` is set by an approved return.
- Invalid transitions are rejected server-side.
- Cancel restores stock once, same guard as user cancel.
- Delivered enables return review; returns queue is a filter on the order list
  (`?return=requested`), not a separate page.

**Acceptance:** status changes persist, history grows, invalid jumps fail with
a readable message, cancel restores stock once.

### Task 3.3: Return review

**Files:** `AdminOrderDetail.jsx`, `orderService.js`.

Approve or reject a requested return with one action. Approve restocks once.

**Acceptance:** approve and reject both update item and order views; stock moves
only on approve.

### Task 3.4: Inventory page

**Files:** new `frontend/src/pages/admin/AdminInventory.jsx`,
`frontend/src/App.jsx`, existing admin product update endpoint.

- Table: product, category, price, stock, status.
- Filters: All, Low stock (5 or fewer), Out of stock. Search by name.
- Inline stock edit using the existing product update path. No new model.
- Link to the full product editor for everything else.

**Acceptance:** editing stock updates the storefront after reload; low and out
filters match the product manager counts.

## Phase 4: Verification and handoff

- Backend: `npm test` runs `tests/*.test.js`, all green.
- Frontend: lint and build green.
- Headful desktop and mobile, one continuous path:
  wishlist -> move to cart -> checkout -> COD -> success -> orders -> detail ->
  cancel one item -> return another after delivery -> invoice.
- Admin: order list filters -> status flow -> return approve -> inventory edit.
- Negative checks: other user's order, double cancel, invalid transition,
  return without reason, blocked category, unlisted product.
- Update `PENDING.md` with closed items and remaining backlog.
- Merge `week-3` to `main`, push both branches, confirm clean tree.

## Decisions needed before Phase 1

| # | Decision | Recommended default |
|---|---|---|
| 1 | ~~Adopt `react-hook-form`~~ | Done in Phase 0, `7.93.0` is in the product form |
| 2 | Invoice generation | Server-side `pdfkit`, real download endpoint, testable |
| 3 | Return restock timing | On admin approval, not on request |
| 4 | Blocked category scope | Hide the category and its products from the storefront; admin still sees both |
| 5 | Branch name | `week-3`, cut from `main` after `week-2` merges |
| 6 | Checkout layout | Accordion (address, then payment, then review) like IKEA, deferred here from the research pass. Alternative: one page with three steps |
| 7 | Order status ladder | `placed → shipped → out_for_delivery → delivered`, with `cancelled` and `returned` as terminal side states. Confirmed 11 Dec; revised 31 Dec 2026 (packed removed, out_for_delivery added, cancel only from placed) |

## Out of scope

- Online payments, superadmin, and the optional PENDING items listed as
  "after Module 18" above.
- Module 18 non-code tasks: TED audio notes, typing, seminar video, progress
  video, LeetCode. Those are coursework submissions, not app work.

## Estimates

All assumed, to be corrected after Task 0.2 is diagnosed. Phases 0 and 0.5 are
done; the Module 18 rows below still stand.

| Phase | Estimate |
|---|---|
| 0: M17 pendings | 5 to 7 hours |
| 1: Checkout foundation | 5 to 7 hours |
| 2: User orders | 7 to 9 hours |
| 3: Admin orders and inventory | 6 to 8 hours |
| 4: Verification | 2 to 3 hours |
| Total | 25 to 34 hours, about 3 to 4 working days |
