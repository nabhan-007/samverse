# Samverse — Pending

Project backlog. Global agent tasks stay in `~/.config/opencode/AGENTS.md`;
anything about Samverse lives here.

Updated 2 Dec 2026.

## 1. Research comparable e-commerce sites

- [ ] Collect 8–10 references for the screens we have (home, product listing,
      product detail, cart, checkout, profile, admin) plus 2 premium outliers.
      Start with Amazon, Flipkart, Myntra, Nykaa, Zara, Apple, Samsung, Nike, IKEA.
- [ ] For each, record the URL, a screenshot, and two lines: what to borrow and
      what to avoid. Note mobile behaviour separately.
- [ ] Turn the notes into at most five concrete changes for Samverse, ranked by
      effort vs impact.

Done when: `docs/RESEARCH.md` exists with the reference set and five proposals,
and at least one proposal is either built or rejected with a reason.

## 2. UI/UX skills for the agent

- [ ] Audit the UI skills already installed (`design-taste-frontend`,
      `impeccable`, `web-design-guidelines`, `redesign-existing-projects`) and
      note which ones actually apply to a React/Tailwind e-commerce storefront.
- [ ] Look for gaps: checkout UX, form accessibility, motion, data-viz. Search
      the OpenCode skill registry and GitHub before writing anything custom.
- [ ] Install at most two new skills and run one on a real Samverse screen.

Done when: a skill has produced a reviewed change in this repo, or a written
decision says the installed set is enough.

## 3. Avatars to object storage (S3 or Cloudinary)

Moved from `AGENTS.md` (added 30 Nov 2026, after the M16 review).

- [ ] Avatars are on local disk (`backend/uploads/avatars/`, multer
      diskStorage, served by Express `/uploads`); the DB keeps only
      `user.avatar.{url,publicId}`.
- [ ] Swap multer for S3 or Cloudinary before any multi-instance or ephemeral
      deploy. Migrate the existing files and reuse `publicId` as the delete key.
- [ ] Product art is inline SVG today, so avatars are the only upload to move.

Done when: uploads survive a redeploy with the local disk wiped, and deleting an
avatar removes the stored object.

## 4. Super admin / staff roles — deferred

Decision 2 Dec 2026: one ENV-seeded admin is enough until a second staff account
exists. The seeded account behaves as the super admin: it cannot be blocked or
deleted from the console, and its credentials rotate through `.env` + reseed.

- [ ] Add `role: "superadmin"` only when staff accounts are actually needed.
- [ ] Then: guard admin-management routes with a role check, migrate the ENV seed
      to `superadmin`, add create/disable admin flows, and an audit line per
      action.
- [ ] Keep the rotation rule: the seed script demotes every other admin.

Done when: two staff accounts can exist, only the super admin can create or
disable one, and a credential change revokes the old login.
