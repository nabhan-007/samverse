# UI skill audit

10 Dec 2026. Scope: which UI/UX skills actually apply to Samverse, which gaps
are real, and what was installed. Done for PENDING.md #2.

## Installed before this audit

| Skill | Covers | Applies to Samverse? |
| --- | --- | --- |
| `design-taste-frontend` | Landing pages, portfolios, redesigns | Partly. Its own header excludes "dashboards, data tables, multi-step product UI", so it fits the home page and nothing in admin |
| `impeccable` | Product UI, forms, states, motion, a11y, design systems | Yes, the broadest fit. `harden` for a11y, `animate` for motion, `polish` for detail |
| `web-design-guidelines` | Vercel Web Interface Guidelines review | Yes, as a checklist on any screen before commit |
| `redesign-existing-projects` | Audit and upgrade an existing front end | Overlaps `impeccable`; only useful as a second opinion |

## Gaps named in PENDING.md #2

| Gap | Covered? | Evidence |
| --- | --- | --- |
| Checkout UX | Partly | `impeccable` covers forms and flow, but nothing specific to carts and payment steps. Registry skills for this exist at 179, 24 and 8 installs, below the 1K bar, so none was installed |
| Form accessibility | No, in depth | `web-design-guidelines` is a checklist, not a fix guide. Now covered by the new skill |
| Motion | No | `impeccable` animates but does not judge where motion belongs. Now covered by the new skill |
| Data visualisation | No | Nothing credible above 1.2K installs, and admin has no charts until the M18 orders module. Deferred |

## Installed

| Skill | Source | Installs | Why |
| --- | --- | --- | --- |
| `find-animation-opportunities` | `emilkowalski/skills` | 316K | Decides where motion earns its place and where it does not, with exact durations and easings. Written by the author of Sonner and Vaul |
| `better-accessibility` | `jakubkrehel/skills` | 46K | Keyboard, focus, ARIA, names, announcements, reduced motion, WCAG 2.2. Fills the two gaps above in one skill |

Both are read-only reviewers. Neither writes code, so neither can quietly
change the storefront.

## Deliberately not installed

| Candidate | Installs | Reason |
| --- | --- | --- |
| `uxcel-lab/product-skills@ux-checkout-payment` | 179 | Below the trust bar; checkout is also M18 scope |
| `checkout-page/ecommerce-skills@checkout-ux` | 24 | Too small a sample to trust |
| `ibelick/ui-skills@fixing-accessibility` | 25K | Duplicate of the installed a11y skill |
| `ibelick/ui-skills@fixing-motion-performance` | 30K | Useful later, but performance is not the current problem |

## What gets run, and where

`find-animation-opportunities` runs on the app shell first: header, home
sections, product card, and the route fallback. Its proposals feed PENDING #18
(the logo loader) and any home-page motion decision, so the skill produces a
reviewed change in this repo rather than a document nobody reads.

`better-accessibility` runs on the checkout and address forms, which are the
highest-risk surfaces for keyboard and screen-reader use.

## Revisit when

- The catalogue becomes multi-brand, which changes the listing facets.
- The M18 orders module lands, which brings tables and eventually charts.
