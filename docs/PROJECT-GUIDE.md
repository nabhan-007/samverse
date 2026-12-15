# Samverse — project guide

This document explains how the whole project is built: the shape of the system,
what every folder is for, how each of the five exam portals is implemented, and
why the code is arranged the way it is. Read this once and you can answer
questions about any file in the repository.

For review answers in spoken form, use `STUDY-NOTES.md`. This file is the map;
that one is the script.

---

## 1. What the project is

Samverse is a Samsung-style e-commerce storefront. It is deliberately **not** a
working shop: products, cart, orders, wishlist, coupons, returns, referrals and
reports are outside Module 16 and are not implemented.

What is implemented is the part the module grades — **identity and account
management**:

- a visitor can create an account, prove they own the email with a real code,
  sign in with a password or with Google / Facebook, and recover a forgotten
  password;
- a signed-in shopper can see their profile, change their photo, name and phone,
  change their email (proving the new one with a code), change their password,
  and manage delivery addresses;
- staff can sign in to a separate console, search accounts, page through them, open
  a user's details, edit their name and phone, and block, unblock or delete them.

Everything else on the home page is a static catalogue that exists so the screen
looks finished.

---

## 2. The shape of the system

Two separate applications in one repository.

```
Browser
  │
  ├── http://localhost:5173 ── React SPA (Vite)  ── frontend/
  │        │
  │        └── axios, JSON, Bearer token ──► Express :5000 (or /api via the Vite proxy)
  │                                              Express API ── backend/
  │                                                   │
  │                                                   └── Mongoose ──► MongoDB
  └── Google / Facebook ── OAuth redirect back to the API ──► SPA
```

- The frontend is a single-page app. It never renders HTML on the server; it
  fetches JSON and draws the result.
- The backend is a JSON API only. It has no views and no templating engine.
- MongoDB runs in Atlas. Only 5173 ever needs to leave the laptop; Express stays
  on localhost and the Vite proxy reaches it over TLS.

### Dev database

Dev runs on Atlas. The tests do not: `backend/tests/test.env` points them at a
local MongoDB single-node replica set (`rs0`, database `samverse_test`), so the
suite runs offline and leaves the Atlas data alone. That local server was
converted from standalone on 15 Dec 2026 by adding `replication.replSetName:
rs0` to `mongod.cfg`, restarting the service and running `rs.initiate()` once.

Browser e2e follows the same rule: Playwright starts an API on `:5100` with a
disposable `samverse_e2e` database on that local replica set (the seed refuses
any name that does not end in `_e2e`) and previews the built SPA on `:4173`
behind the `/api` proxy, so the run never points at Atlas and never reuses a
dev server.

Atlas rejects TLS from any IP that is not on its Network Access list, so after
joining a new network run:

```
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\atlas-allow-ip.ps1
```

`npm run dev` in `backend/` runs the same script as a `predev` step, and a
failure there is ignored so the API still starts.

The script reads `MONGODB_ATLAS_PUBLIC_API_KEY`, `MONGODB_ATLAS_PRIVATE_API_KEY`
and `MONGODB_ATLAS_PROJECT_ID` from the user environment (set 11 Dec 2026,
never committed) and adds the current public IP. The access list allows 200
entries per project and costs nothing; prune old ones in the Atlas UI now and
then.

The local MongoDB copy at `C:\Users\mhodn\AppData\Local\MongoDB\data` is the
offline fallback. The user task `Samverse MongoDB` starts it at logon; switch
`.env` to the commented local URI to use it.

Why two apps instead of server-rendered pages: the exam asks for a separate
admin surface and a mobile-reachable link. A JSON API can be consumed by both
surfaces and by a phone through a forwarded port without rewriting anything.

---

## 3. Folder map

### 3.1 Backend — `backend/`

```
backend/
├── src/
│   ├── server.js          reads .env, connects Mongo, starts listening
│   ├── app.js             builds the Express app, mounts routes, /health, /uploads
│   ├── config/db.js       Mongoose connection
│   ├── routes/            URL → controller, nothing else
│   ├── controllers/       read req, call a service, write res
│   ├── services/          all business rules; throws Error with .status
│   ├── models/            Mongoose schemas only
│   ├── middlewares/       auth, admin check, validation runner, upload, errors
│   ├── validators/        pure functions returning { field: message }
│   └── utils/             mailer, JWT signing, seed scripts
├── uploads/avatars/       written by multer, gitignored
└── .env                   secrets, gitignored
```

Each folder has exactly one job:

| Layer | May do | May not do |
|---|---|---|
| Route | pick the middleware chain for a URL | contain logic |
| Validator | return an object of field errors | touch the database |
| Controller | read `req`, call one service, send `res` | contain business rules |
| Service | all rules, database access, throw `Error` with `.status` | know about `req` / `res` |
| Model | describe the data and its indexes | contain rules |

The payoff is visible in one place: `authService.login` is called by **both**
`authController.login` (shoppers) and `adminController.login` (staff). The rule
"blocked accounts cannot sign in" exists once, not twice.

### 3.2 Frontend — `frontend/`

```
frontend/src/
├── main.jsx               React root
├── App.jsx                two routers: /admin/* and everything else
├── index.css              Tailwind entry + brand tokens
├── api/
│   ├── axios.js           base URL, attaches the user token, renews via cookie
│   ├── auth.js            access token + user in localStorage, useAuth() hook
│   └── admin.js           separate axios instance with the admin token
├── components/
│   ├── Header.jsx         storefront header, reflects signed-in state
│   ├── Logo.jsx           the Samverse mark (32×32 SVG) used by every shell
│   ├── Footer.jsx         dark four-column footer
│   ├── Avatar.jsx         provider/uploaded photo, initials fallback
│   ├── AuthLayout.jsx     split layout used by every auth screen
│   ├── OtpInput.jsx       six-box code input with paste + arrow keys
│   ├── SsoButtons.jsx     Google and Facebook buttons
│   ├── DeviceArt.jsx      inline SVG phones/tablets/watches/buds
│   ├── profile/           AddressModal, ChangeEmail, ChangePassword
│   └── admin/             AdminShell, ConfirmDialog
├── pages/
│   ├── Home.jsx           static storefront home
│   ├── SignIn / SignUp / VerifyOtp / ForgotPassword / ResetPassword
│   ├── Profile.jsx        display page
│   ├── EditProfile.jsx    edit page (name, phone, email, password)
│   ├── AuthCallback.jsx   receives ?token= from the OAuth redirect
│   └── admin/             AdminSignIn, AdminUsers, AdminUserDetail
├── data/products.js       hardcoded catalogue for the home page
├── hooks/useCountdown.js  shared second-ticker (OTP timer, deals timer)
└── utils/                 initials for the avatar fallback, phone formatting
```

`App.jsx` is worth reading first. It splits the app in two:

```jsx
<Route path="/admin/*" element={<Admin />} />   // no header, no footer
<Route path="*" element={<Storefront />} />     // header + main + footer
```

That is why the admin console has no shop chrome, and why `/admin/anything`
cannot accidentally fall through to the storefront.

---

## 4. One request, end to end

Take `POST /user/auth/register`, the first half of signup.

1. `app.js` mounts `authRoutes` at `/user/auth`.
2. `authRoutes.js` applies `validate(validateRegister)` to the route.
3. `validateMiddleware` runs the validator, gets `{ email: "…" }` back, and if it
   is non-empty responds `400 { success:false, message:"Validation failed", errors }`
   — the frontend paints those under the fields.
4. `authController.register` takes the four fields off `req.body` and calls
   `authService.requestSignup`.
5. The service rejects a duplicate email with `409`, hashes the password with
   bcrypt, and hands `{ name, email, phone, passwordHash }` to
   `otpService.issue` as the **payload**.
6. `otpService` makes a 6-digit code with `crypto.randomInt`, upserts one `Otp`
   document for `email + purpose`, sets `expiresAt = now + 120s`, and mails it.
7. The response is `201 { data: { email, expiresIn: 120 } }`. **No token.**

Step 7 is the part people ask about. Registration does not create a user. It
reserves a pending signup, with the password already hashed, inside the OTP
document. The `users` row is only written once the code is proven — so an
unverified email can never hold an account.

---

## 5. Data model

Three collections. Every relationship is explicit.

### `users`

| Field | Type | Notes |
|---|---|---|
| `name`, `email`, `phone` | String | `email` unique, lowercased; `phone` is required at signup, `null` for an SSO account until the user adds one |
| `passwordHash` | String | bcrypt, cost 10; random for SSO-only accounts |
| `provider` | `local` / `google` / `facebook` | how the account signs in |
| `providerId` | String | the id at that provider; `provider + providerId` is how SSO finds you |
| `role` | `user` / `admin` | checked by `adminMiddleware` |
| `isBlocked` | Boolean | re-read on **every** request by `authMiddleware` |
| `avatar` | `{ url, publicId }` | `url` is served; `publicId` is the filename used to delete the old file |
| `emailVerified` | Boolean | true after OTP signup or SSO |

`mustChangePassword` was removed on 2 Dec 2026. It was never set, never read,
and the account page that could have satisfied it no longer exists. It returns
only alongside staff-created accounts, together with a first-login page.

`timestamps: true` adds `createdAt`, which is what the admin table sorts on.

### `addresses`

`userId` (indexed), `name`, `label`, `address`, `city`, `pin`, `phone`,
`isDefault`. Every query is scoped by `userId`, so there is no endpoint that can
read or write another user's row.

### `otps`

`email`, `purpose` (`signup` / `reset` / `email-change`), `code`, `payload`,
`attempts`, `expiresAt`.

A **unique index on `email + purpose`** is the core design decision: a signup
code, a password-reset code and an email-change code for the same address can
never overwrite each other, and requesting a second code for the same purpose
replaces the first rather than creating a pile.

`payload` is what makes resend cheap. For a signup it holds the hashed password
and the typed details, so a user whose code expired can press **Resend code**
without retyping the form.

---

## 6. Portal 1 — Git setup

Repository: `github.com/nabhan-007/samverse`.

```
main            ← only ever receives merged pull requests
└── week-1      ← the integration branch for this module
    ├── auth-login
    ├── admin
    ├── frontend
    ├── otp-signup
    ├── auth-extras
    └── ...
```

- `main` only receives merges from `week-1`; nobody commits to it directly.
  Feature work lands on `week-1` as one squash commit — through a pull request
  while the work went to GitHub (#1–#29), and as a local squash merge after that.
  The local commits keep the same numbering convention (#30 onward) so the history
  reads as one sequence; the number in those titles is not a GitHub PR number.
- Each squash commit names the block and carries its PR number when there is one,
  so `git log` reads as a build history rather than a list of "update" commits.
- `backend/.env`, `node_modules`, `dist` and `uploads` are gitignored.
  `frontend/.env` is committed on purpose: it holds only `VITE_API_URL=/api`.
  No secret has ever been committed.

This is what the portal asks for: initialise a repository, branch for development
and for feature work, commit and push regularly.

---

## 7. Portal 2 — Admin side

### Sign in

`/admin/login` → `POST /admin/auth/login` → `adminController.login` →
`authService.login` (the same function the shopper login uses) → then a check
that `role === "admin"`, otherwise `403 Admin access only`.

The admin token is stored under a **different localStorage key** (`adminToken`,
`adminUser`) and sent by a **separate axios instance** (`api/admin.js`). The
admin refresh token has its **own httpOnly cookie** (`adminRefresh`), so signing
into the console does not sign you out of the store, and the two sessions can
coexist while you demo.

### User management

`/admin/users` → `GET /admin/users?search=&page=&limit=` → `adminService.listUsers`.

| Requirement | Where it is done |
|---|---|
| Search with a clear button, backend | `adminService` builds `$or` over name/email/phone with `escapeRx` on the input; the input has an ✕ that resets the query and page |
| Pagination, backend | `skip((page-1)*limit).limit(limit)` plus `countDocuments` for `totalPages`; the compact pager sits above the table — a rows-per-page selector (10 / 25 / 50), a `1–10 of 57` range and chevron page controls — and plain Previous / Next buttons close the table at the bottom |
| Latest first | `sortMap.latest = { createdAt: -1 }` is the default |
| Block / unblock with confirmation | `PATCH /admin/users/:id/block|unblock`; the UI opens `ConfirmDialog` first and explains what will happen |
| Delete with confirmation | `DELETE /admin/users/:id` removes the user, their addresses and their uploaded photo; only `role: "user"` documents are touchable, so an admin id answers `404` |
| User detail and edit | clicking a row opens `/admin/users/:id`; `GET` returns the profile and addresses, `PATCH` edits name and phone with the same validator as the shopper profile |

`escapeRx` escapes regex metacharacters before `new RegExp(...)`, so typing `.*`
or `(` searches for those characters literally instead of crashing the server or
widening the query.

Two smaller decisions in the same screen: typing is debounced by 350 ms so a
search does not fire on every keystroke, and a new search resets to page 1 so you
never land on an empty page 3.

### User detail

Clicking a row (or its **View** link) opens `/admin/users/:id` →
`GET /admin/users/:id` → `adminService.getUser`, which returns the account plus
its addresses. `PATCH /admin/users/:id` reuses `validateProfileUpdate` and
`normalizePhone`, so the admin edits **name and phone** under the same rules as
the shopper: no digits in the name, optional phone stored as `+91XXXXXXXXXX`.

Email is deliberately **not** editable here. Ownership is proved by a code sent
to the new address (`/user/email-change`), and letting staff overwrite an email
would bypass that proof. The detail page still carries block/unblock and delete,
each behind the same confirmation dialog as the table.

### Admin credentials

The admin is seeded from `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in
`backend/.env` (`npm run seed:admin`). There is no self-service account page:
rotating a leaked login means editing the env values and rerunning the script,
which also demotes every other admin so the old address loses access. The
seeded account cannot be blocked or deleted from the console because
`/admin/users` only touches `role: "user"` rows.

---

## 8. Portal 3 — User side

### Home

`/` renders `pages/Home.jsx` from `data/products.js`. Six sections in Figma order:
hero, four category tiles, Featured Products, Deals of the Day with a live
countdown, Best Sellers, Recently Viewed. Product data is hardcoded and no
product API exists — the screen is graded, the catalogue is not. The device
pictures are inline SVG (`components/DeviceArt.jsx`), so the page needs no image
assets and works offline.

### Signup and login with validation

- `/signup` collects name, phone, email, password, confirm.
- Validation runs **twice**: `validators/authValidator.js` on the server, and
  the same rules inline in the form so the user sees the error before a round
  trip. The server copy is the one that counts.
- Rules: name 3+ characters and no digits; a 10-digit mobile starting 6–9, with
  or without `+91` (the API stores the canonical `+91XXXXXXXXXX`); password 8+
  with upper case, lower case and a digit; passwords must match.
- `/signin` → `POST /user/auth/login`. A wrong email and a wrong password return
  the **same** `401 Invalid email or password`, so the response cannot be used to
  discover which addresses are registered.

### Signup with OTP (timer and resend)

1. `/signup` submits → `POST /user/auth/register` → `201 { expiresIn: 120 }`.
2. The SPA navigates to `/verify-otp` with `{ email, expiresIn }` in router state.
3. `useCountdown` ticks down from 120 and shows `Expires in 01:45`.
4. `POST /user/auth/verifyotp` checks in this order: **exists → expired → too
   many attempts → wrong code → correct**. A wrong code returns
   `400 Invalid code. N attempts left.`
5. On success the OTP document is deleted, the user is created with
   `emailVerified: true`, and `{ token, user }` comes back.
6. When the timer hits zero the screen says **Code expired** and enables
   **Resend code**, which calls `POST /user/auth/resendotp`. Resend re-issues a
   code against the stored payload, so the form does not need to be retyped.

Limits: 120 s TTL, 5 attempts, one document per `email + purpose`.

### Single sign-on (Google and Facebook)

No Passport. The code flow is done by hand in `services/oauthService.js` and
`controllers/oauthController.js`:

1. `GET /user/auth/google` builds the provider URL with a random `state` stored in
   an **httpOnly SameSite=Lax cookie**, then redirects.
2. The provider returns to `GET /user/auth/google/callback` with `code` and
   `state`. A mismatched `state` is rejected — that is the CSRF guard.
3. The code is exchanged for an access token (`POST` with a form body for both
   providers), then the profile is fetched.
4. The account is resolved in this order: match `provider + providerId` → match
   by email (and link the provider onto the existing row) → otherwise create a
   new user with a random password hash and `emailVerified: true`.
5. The API stores a hashed, single-use code (two minutes) and redirects to
   `${FRONTEND_URL}/auth/callback?code=…`, never with a token.
   `AuthCallback.jsx` posts the code to `/user/auth/oauth/exchange`, receives the
   access token, and the response sets the refresh cookie.

The provider's profile photo is copied into `avatar.url` only when the account
has no photo of its own, so an upload always wins. Provider URLs can expire; the
`Avatar` component falls back to initials when the image stops loading.

Facebook's Graph API is pinned to `v26.0` in `oauthService.js`; older versions
are retired.

### Forgot password

`/forgot-password` → `POST /user/auth/forgotpassword` issues a `reset` code →
`/reset-password` asks for the code first. **Verify code** calls
`POST /user/auth/verify-reset-code`, which checks the code **without spending it**
(`otpService.verify({ consume: false })`). Only then do the password fields appear;
**Update password** sends the same code to `POST /user/auth/newpassword`, which
verifies it again, deletes it and saves the new hash. Reusing a code after it has
been used returns `400 No active code. Request a new one.`

An unknown email returns `404 No account with this email`. That is a deliberate,
documented simplification: a production site would answer `200` regardless so the
form cannot be used to enumerate accounts.

### Profile

Two pages, as the module asks.

- **`/profile` — display.** Avatar (click to replace), name, phone, email, member
  since, the saved address list, and buttons to edit or sign out.
- **`/profile/edit` — edit.** Name and phone with a **Save Profile Changes**
  button in the page header, the registered email with a verified badge, the
  change-email flow, and the change-password form. **Cancel** returns without
  saving.

| Detail | How |
|---|---|
| Profile image | `POST /user/profile/avatar`, `multipart/form-data`, multer writes to `uploads/avatars`, served by `express.static("/uploads")`; the previous file is deleted after a successful save; 2 MB, jpg/png/webp |
| Address | shown on the display page, managed through `AddressModal` |
| Email change | `POST /user/email-change` issues a code to the **new** address with `payload: { userId }`; `POST /user/email-change/verify` checks the code, checks it belongs to this user, checks the address is free, then swaps it |
| Change password | `PUT /user/change-password` needs the current password; SSO accounts are refused because they have no password to change |

Splitting the pages matters for more than tidiness: the display page is a read
surface, so the destructive and multi-step actions (email change, password
change) are one click away instead of permanently on screen.

### Address management

`GET/POST /user/addresses`, `PUT/DELETE /user/addresses/:id`.

- Every query carries `userId: req.user.id`.
- Exactly one default: the first address is forced to default, setting a new
  default unsets the rest, deleting the default promotes the newest remaining
  one.
- Delete is a two-step confirm in the UI (`Delete` → `Confirm delete` / `Keep`),
  so nothing is destroyed on a single misclick.

The PIN field has an optional **Verify** button: `GET /user/pincode/:pin` asks
India Post's free directory (`api.postalpincode.in`) and answers the district and
state, filling the city when it is empty. It is advisory — a slow or unreachable
directory returns `502` and never blocks saving an address; six digits are still
enforced on save.

---

## 9. Portal 4 — Project structure

The requirement is separation of concerns (routes, controllers, models,
services) and consistent naming. Both are literal here:

- Every backend folder is named for its layer, and every file inside is named
  `<feature><Layer>.js` — `authRoutes`, `authController`, `authService`,
  `authValidator`, `authMiddleware`.
- A feature never reaches across a layer. Routes import controllers; controllers
  import services; services import models. Nothing imports upward.
- Errors are one shape everywhere: services throw `Error` with a `.status`, and
  `middlewares/errorMiddleware.js` turns that into
  `{ success: false, message }`. Multer's file-size error, Mongo's duplicate key
  error, a bad ObjectId (`CastError`) and a schema `ValidationError` are mapped
  there too, so the client sees one format.
- Validation lives in `validators/` as pure functions returning
  `{ field: message }`, which is why the same object can be rendered under the
  fields and returned as JSON.

---

## 10. Portal 5 — Make it live

VS Code port forwarding, no hosting. Only **5173** is forwarded and set to
**Public**; the reviewer opens that one address. Express stays on localhost and
the Vite proxy sends `/api/*` to it, so there is one public origin, no CORS and
the OAuth state cookie stays same-site.

The full procedure, including what to change in `.env` and in the two OAuth
consoles, is in `PORT-FORWARDING.md`. Three things that bite if forgotten:

- `frontend/.env` stays `VITE_API_URL=/api`; Vite only reads it at boot.
- `backend/.env` must set `API_URL` and `FRONTEND_URL` to the forwarded 5173
  origin (`API_URL` ends in `/api`), because the OAuth callback comes back
  through the proxy.
- `vite.config.js` lists `server.allowedHosts: [".devtunnels.ms"]`. Vite rejects
  unknown `Host` headers, so without that entry the forwarded URL answers
  `Blocked request. This host is not allowed.`

---

## 11. API reference

All responses are JSON. Success is `{ success: true, ... }`; failure is
`{ success: false, message }`, plus `errors: { field: message }` for validation.
`GET /health` answers `{ ok: true, service: "samverse-api" }` without touching
Mongo — the quickest way to check the API before forwarding a port.

### Auth — `/user/auth`

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/register` | name, email, phone, password, confirmPassword | `201 { data:{ email, expiresIn } }` |
| POST | `/verifyotp` | email, code | `200 { token, user }` |
| POST | `/resendotp` | email | `200 { data:{ email, expiresIn } }` |
| POST | `/login` | email, password | `200 { token, user }` |
| POST | `/forgotpassword` | email | `200` |
| POST | `/verify-reset-code` | email, code | `200` — code checked, not consumed |
| POST | `/newpassword` | email, code, password, confirmPassword | `200 { token }` |
| GET | `/google`, `/facebook` | — | `302` to the provider |
| GET | `/:provider/callback` | — | `302` to the SPA with `?token=` |

### Profile — `/user` (Bearer token required)

| Method | Path | Purpose |
|---|---|---|
| GET | `/profile` | own profile, never `passwordHash` |
| PUT | `/profile` | name + phone |
| POST | `/profile/avatar` | multipart image upload |
| PUT | `/change-password` | current + new password |
| POST | `/email-change` | code to the new address |
| POST | `/email-change/verify` | confirm the new address |
| GET / POST | `/addresses` | list / add |
| PUT / DELETE | `/addresses/:id` | edit / remove |
| GET | `/pincode/:pin` | India Post lookup for the address form |

### Admin — `/admin`

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/auth/login` | — | staff sign-in |
| GET | `/users` | admin | `search`, `page`, `limit`, `sort` |
| GET | `/users/:id` | admin | one user plus their addresses |
| PATCH | `/users/:id` | admin | edit name and phone |
| PATCH | `/users/:id/block` | admin | block |
| PATCH | `/users/:id/unblock` | admin | unblock |
| DELETE | `/users/:id` | admin | delete a user, their addresses and their photo |

Admin credentials come from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `backend/.env`
(`npm run seed:admin`); there is no account screen. `protect` accepts either
role, and `adminOnly` guards only the admin user routes.

### Guards

- `authMiddleware` (`protect`) reads `Bearer`, verifies the JWT, re-loads the
  user, and rejects with `403` if `isBlocked`. Re-loading is what makes a block
  take effect immediately, even though the access token is valid for 15 minutes.
- The frontend answers that `403 Account blocked` with a response interceptor in
  `api/axios.js`: it clears the token and lands on `/signin?blocked=1`, where the
  page explains the block instead of looking like a random logout.
- `adminMiddleware` (`adminOnly`) runs after `protect` and requires
  `role === "admin"`. Authentication says who you are; this says what you may
  touch.

---

## 12. UI system

- Tailwind 4 through `@tailwindcss/vite`. Brand tokens live in `index.css`:
  `--color-brand: #1a44d6`, `--color-brand-dark: #12339f`, `--color-ink: #15171c`.
- Storefront pages: white or `#f4f7fd` canvas, white cards with a 1 px
  `slate-200` border, `rounded-2xl`, no heavy shadows.
- Home, Header and Footer share one content width: `max-w-[1600px]` with
  responsive side padding, so the hero, header and footer edges line up.
- Auth screens share `AuthLayout` — a dark gradient panel on the left with a
  headline, the form on the right. The admin sign-in deliberately does **not**
  use it: it is a light staff tool, and a full-bleed black page read as a
  marketing hero.
- Layout rule: a short page fills the first screen and the footer starts exactly
  at the fold; a long page scrolls. The storefront `<main>` carries
  `min-h-[calc(100dvh-57px)] md:min-h-[calc(100dvh-65px)]`, so the 57 px mobile
  header and the 65 px desktop header both leave a full-height main.
- Every deliberate difference from the Figma file is recorded in
  `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` with a reason, so
  nothing looks accidental.

---

## 13. Decisions worth defending

| Decision | Why |
|---|---|
| Express, not Next | The module is about routing, controllers and services; a framework that generates them would hide the work being graded |
| Layered backend, no logic in controllers | One rule, one place — `authService.login` serves both shopper and admin sign-in |
| OTP stored in its own collection | Signup, reset and email-change codes must not collide; a unique index on `email + purpose` guarantees it |
| Password hashed before the code is sent | The plain password never touches the database or an email |
| JWT access token in `localStorage`, refresh token in an httpOnly cookie | The API is stateless JSON, so the SPA holds the short-lived access token and axios sends `Authorization: Bearer`. The refresh token never touches JavaScript, which removes the long-lived XSS exposure; `SameSite=Lax` covers CSRF for the refresh POST, and rotation with reuse detection limits a stolen cookie |
| Blocking re-checked on every request | A block must bite immediately, not when the access token expires |
| Raw OAuth instead of Passport | Two providers, one redirect; the flow is ~120 lines and can be explained line by line |
| Avatars on local disk, not Cloudinary | No third-party account, no key to leak, and `express.static` is one line |
| Static catalogue on the home page | Products are out of scope; the screen is graded, the API is not |

---

## 14. What is deliberately absent

Listed here so nobody has to guess whether something is missing or skipped.

- **Products, product detail, cart, checkout, orders, wishlist, coupons,
  returns, referrals, wallet, support** — outside Module 16. The header's heart
  and cart icons are decorative buttons, not links to missing pages.
- **Refresh tokens** — shipped 11 Dec, described below.
- **Server-side logout** — shipped 11 Dec: signing out deletes the refresh row,
  so the session cannot be renewed. An access token already issued still works
  for its remaining 15 minutes; that is the accepted cost of not running a
  denylist.
- **Rate limiting** on `login`, `resendotp` and `forgotpassword` — a determined
  sender could spam a mailbox or guess passwords. Documented gap, not an
  oversight.
- **Email enumeration protection on forgot-password** — it answers `404` for an
  unknown address so a typo fails loudly. A production site would answer `200`
  regardless so the form cannot be used to discover accounts.
- **Cloud image storage** — product images and avatars live in Cloudflare R2; only
  URLs are stored in Mongo.
- **Tests** - `backend/tests` holds 43 tests run with `npm test`.

### Short-lived access tokens

| Piece | As built |
|---|---|
| Access token | 15-minute JWT, same `{ id, role }` claims |
| Refresh token | 32 random bytes, only its SHA-256 stored in Mongo, 30 days |
| Transport | **httpOnly SameSite=Lax cookie** (`refreshToken`, or `adminRefresh` for staff); the body of the refresh call only says which scope to read |
| Rotation | revoke and reissue run in **one MongoDB transaction**, so a crash cannot orphan the session |
| Reuse | presenting a rotated token revokes every live session for that user |
| Endpoints | `POST /user/auth/refresh`, `POST /user/auth/logout`, `POST /user/auth/oauth/exchange` |
| Axios | on 401, one shared refresh for all waiting requests, each retried once, then sign out |
| Admin | separate `adminRefresh` cookie and `scope: "admin"` refresh call, so a shopper and a staff session can coexist in one browser |
| OAuth | the callback redirects with a hashed, single-use code (two minutes); the exchange route sets the cookie and returns only the access token |
| Revocation | logout and password reset delete rows; block and delete are re-checked when the token is rotated |

Blocked users are still re-checked on every request, so a refresh cannot revive a
blocked account.

---

## 15. Reading order if you have ten minutes

1. `backend/src/app.js` — see the three mount points.
2. `backend/src/routes/authRoutes.js` — see the middleware chain.
3. `backend/src/services/authService.js` — see where the rules live.
4. `backend/src/services/otpService.js` — see the code that makes signup real.
5. `frontend/src/App.jsx` — see the two-router split.
6. `frontend/src/pages/Profile.jsx` and `EditProfile.jsx` — see display vs edit.
7. `frontend/src/pages/admin/AdminUsers.jsx` — see search, paging and confirm.
