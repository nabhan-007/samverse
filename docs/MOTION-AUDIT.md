# Motion audit

10 Dec 2026. Run with `find-animation-opportunities` on the storefront shell.
Scope: header, home, product card, cart, admin dialogs, route fallback. Rows are
ordered by leverage, not by appeal.

## Opportunities

| # | Location | Today | Purpose | Frequency | Suggested motion |
| --- | --- | --- | --- | --- | --- |
| 1 | `App.jsx:35` | Lazy route swap shows a bare text line, and the fallback boundary sits above `Header`, so a slow chunk blanks the whole page | Preventing a jarring change | Occasional | **Built as #18.** Boundary moved inside `main`; mark breathes `opacity 0.45 → 1, scale 0.96 → 1`, 1400 ms `cubic-bezier(0.77,0,0.175,1)`; words fade in at 700 ms |
| 2 | `ProductCard.jsx:44` | Hover lifts the card, but touch devices get no response at all before navigation | Feedback | Tens/day | **Built 12 Dec.** `active:scale-[0.99]`, `transition` 160 ms `cubic-bezier(0.23,1,0.32,1)` |
| 3 | `Header.jsx:231` | Cart badge number changes with no cue that the add landed | Feedback | Occasional | **Built 12 Dec.** Scale pop `1 → 1.12 → 1`, 180 ms `cubic-bezier(0.23,1,0.32,1)`, keyed on count |
| 4 | `components/admin/ConfirmDialog.jsx:11` | Destructive admin confirm appears instantly | Preventing a jarring change | Occasional | **Built 12 Dec.** Backdrop `opacity 0 → 1` 150 ms; card `opacity 0, scale 0.97 → 1`, 200 ms, `cubic-bezier(0.23,1,0.32,1)` |
| 5 | `pages/Cart.jsx:391` | Coupons panel replaces the summary with no bridge | Spatial consistency | Occasional | **Built 12 Dec.** `opacity 0, translateY(4px) → 1, 0`, 150 ms `cubic-bezier(0.23,1,0.32,1)` |

## Rejected

- `Header.jsx:240` nav link hover — tens of times a day and already a 150 ms
  colour change. More motion here is noise.
- `ProductDetail.jsx:301` gallery zoom — already 120 ms in, 200 ms out, which is
  the correct asymmetry. Leave it.
- `ProductDetail.jsx:535` and `Support.jsx:37` accordion arrows — already
  transition and rotate on open.
- Home deal countdown — functional data the user is reading. Nothing should move.
- Listing page filter transitions — high frequency, and motion competes with
  scanning results.

## Verdict

Samverse needs very little motion, and is close to right. Everything that moves
today moves on hover or on a state change that is already legible. The one real
defect was the route fallback: it was a text flash that also removed the header.
That is fixed. If only one more row gets built, make it #2, because it is the
only gap that affects touch users.

Rows 2 to 5 were built on 12 Dec and all respect `prefers-reduced-motion`.
The only motion left is whatever the browser needs to explain a state change.
