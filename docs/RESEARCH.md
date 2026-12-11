# Reference research

10 Dec 2026. Nine sites, five screens each where the site allowed it, plus
mobile passes. Screenshots are in `shots/` (1280 px wide JPEG). Every note below
was written from the screenshots in this folder, not from memory.

## Coverage

| Site | Home | Listing | Detail | Cart | Checkout | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Amazon | yes | yes | yes | empty | gated | Cart is empty until you sign in, so no guest checkout to see |
| Flipkart | yes | yes | yes | gated | gated | "Missing Cart items? Login" instead of a cart |
| Myntra | yes | yes | yes | empty | empty | Cart shows the BAG / ADDRESS / PAYMENT stepper even when empty |
| Nykaa | yes | yes | yes | blank | no | Cart rendered nothing usable; treated as not captured |
| Zara | yes | yes | yes | no | no | Cart is behind the SPA; not captured |
| Apple | yes | yes | yes | empty | no | "Bag" is empty without a configured phone |
| Samsung | yes | yes | campaign | empty | no | The detail URL is a campaign page, not a buy page |
| Nike | yes | yes | no | yes | no | Product links are scripted, not anchors, so the PDP was not reachable |
| IKEA | yes | yes | yes | yes | yes | The only full guest checkout captured |

Honest gaps: Nykaa cart, Zara cart and checkout, Nike PDP. Each needed an
account or a scripted route the crawler could not reach.

## Per site

| Site | What to borrow | What to avoid |
| --- | --- | --- |
| Amazon | Four-icon trust row under the buy box (replacement, delivery, warranty, pay on delivery); offer cards for cashback and bank discounts; colour swatches after the price | Keyword-stuffed product titles; requiring an account to hold a cart |
| Flipkart | Variant chips that carry their own price and discount; "Only 6 left" on the low-stock variant; "Sale ends in 04 Hrs : 53 Min : 39 Sec" as boxed digits; rating chip sitting on the image | Six spec bullets per card at this size; a 6,000-result listing with no guidance |
| Myntra | Rating and review count directly beside the price; colour thumbnails inside the buy rail; cart stepper visible before checkout starts | Six image tiles before any text, which is heavy on mobile data |
| Nykaa | Category-led navigation above the fold | Cart that depends on a fully loaded SPA shell |
| Zara | Nothing transferable at Samverse's size | Full-bleed editorial where the wordmark is baked into the photo; every link is 11 px caps |
| Apple | Price as "From ₹16,483/mo. or ₹99,900"; one primary CTA per block; huge type, tiny chrome | No filters or search results anywhere in the buy flow |
| Samsung | Category mega-nav with seven departments | Campaign page as the product URL, with price below the fold |
| Nike | Thin promo ticker with dashed seams and a visible code; search pill in the nav | Type-only labels with no active state |
| IKEA | Numbered accordion checkout (1 Delivery, 2 Details, 3 Payment) with a sticky order summary; PIN code before the address; collapsible discount code; delivery strip under the breadcrumb; image swatches for colour | A marketing popup landing on top of the checkout choice sheet |

## Mobile pass (390 x 844)

| Site | Observation |
| --- | --- |
| Flipkart | Location bar replaces the logo row. Search stays. Category strip with icons. Three-up grid, price plus "with Bank offer" line. No hamburger needed |
| Amazon | Desktop layout leaking: the page is wider than the viewport and scrolls sideways. The image rail stays vertical on the left |
| Myntra | Same editorial banner and brand tiles, stacked; the sticky offer rail becomes a side tab |
| Apple | Hero art fills the screen, nav collapses to three icons |
| IKEA | Utility bar, search, then content. No visible compromise |

The Flipkart mobile header is the one to copy: location, search, cart, then
categories, with no menu button.

## Five proposals, ranked by impact per hour

| # | Proposal | Source | Effort | Impact | State |
| --- | --- | --- | --- | --- | --- |
| 1 | Low-stock badge on variant chips ("Only 2 left") | Flipkart | 15 min | Medium: pushes the buyer to the variant that can ship | **Built** |
| 2 | Sticky add-to-cart bar on mobile product pages | Amazon, Flipkart | 2 h | High: the buy buttons currently sit below the gallery and specs | Deferred, reason below |
| 3 | Facet counts on listing filters ("Apple (14)") | Flipkart | 4 h | Medium: needs an aggregation endpoint | Deferred |
| 4 | Checkout as three numbered accordion steps with a sticky summary | IKEA | M18 | Highest | Rejected for now: it is the Module 18 checkout page, and building it twice is waste |
| 5 | Sale countdown on the product page, matching the card badge | Flipkart | 1 h | Low: the page already prints the end date | Deferred |

### Why #2 is deferred

A sticky bar duplicates Add to cart and Buy now. Cloning both buttons creates
two controls with the same accessible name on one page, and the fix is either
`aria-hidden` on the duplicate (which hides the only visible control from screen
readers on phones) or a real "hide while the inline buttons are on screen"
observer. That observer is the kind of state machine that belongs with the
Module 18 checkout work, where the cart interaction gets rewritten anyway.

### Why the guest cart stays

Amazon and Flipkart both refuse to hold a cart for a signed-out visitor. That is
the single most hostile pattern in the set. Samverse holds a guest cart for
seven days, which is already better, and the research found nothing worth
copying from their auth wall.

## What was built

`frontend/src/pages/ProductDetail.jsx`: variant chips now print "Only N left"
when the variant has 5 or fewer units, matching Flipkart's "6 left" without
inventing urgency beyond the real stock count.

## Rejected outright

- Zara and Apple art direction. Both depend on one hero image per page and a
  single product range. A catalogue with four categories and fifty SKUs cannot
  pay that cost per listing.
- A brand collection (Nike "Jordan" style). The catalogue is single-brand, which
  is already recorded in PENDING #20.
