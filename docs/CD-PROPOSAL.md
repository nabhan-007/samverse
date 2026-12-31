# Samverse CD proposal - 15 Dec 2026

Status: proposal only. Nothing is deployed and no deploy config exists yet.
Owner picks the host first.

## Recommendation

The signup OTP, password reset and email verification all need outbound mail.
The current mailer uses Gmail SMTP on port 465, and the big free PaaS tiers
block outbound SMTP. Two routes keep that working with no mailer change:

- **lap801 + Cloudflare Tunnel**: Rs 0/month, a real shell for seeding, and it
  fits the server already planned for `host.nabhan.co.in` in PENDING. Cost is
  home uptime and your maintenance time.
- **Fly.io personal Free plan**: normal PaaS and an always-on machine inside
  the monthly usage, but it likely wants a card and you must test SMTP 465
  before committing to it.

**Render Free** is the simplest deploy (git push) but blocks SMTP, so signup
and password reset fail there unless the mailer moves to an HTTP email API
(a small `mailer.js` change; separate task, not part of CD).

## Host options

All dollar figures are given by the linked provider docs, checked 15 Dec
2026. INR figures assume Rs 90/US$ (assumed; check the current rate).

| Option | Rough cost | Signup OTP over Gmail SMTP | Catch |
| --- | --- | --- | --- |
| Render Free web service | $0; 750 free instance hours/month per workspace (given) | No: free web services block outbound SMTP ports 25/465/587 (given, Render changelog + third-party writeups) | Sleeps after 15 min idle, about 1 min to wake; ephemeral disk; no shell, no one-off jobs, no persistent disk; may restart at any time; docs say do not use for production. |
| Railway Free / Hobby | Free $0/mo with $5 usage included, no card; Hobby $5/mo always-on (given, Railway docs) | No by default: forum threads ask support to unblock 465/587 | Free plan sleeps idle apps; Hobby about Rs 450/month at Rs 90/US$. |
| Fly.io personal Free plan | $0 platform fee, first $5 usage/month covered; smallest always-on machine $2.19 per 30 days (given, Fly docs) | Unknown: Fly docs recommend HTTP email services instead of direct SMTP. Test `smtp.gmail.com:465` from a machine before choosing | Likely requires a card; shared-cpu 256 MB machine is about Rs 200/month, inside the credit. |
| lap801 + Cloudflare Tunnel | Rs 0/month recurring: server already owned (given), tunnel free tier (assumed) | Yes: own machine, home connection normally allows 465/587 (assumed; test once) | Home power and internet uptime; you patch the OS; needs cloudflared + nginx. Subdomain `samverse.nabhan.co.in` assumed free under your zone. |
| Render paid web service | Price not checked; third-party quotes about $7/mo (unverified) | Yes per third-party: paid instances allow 465/587, port 25 stays blocked everywhere | Only worth it if Render ergonomics matter more than Rs 0. |

## Single-origin layout

In dev, Vite on `:5173` proxies `/api` to Express on `:5000` and strips the
prefix. The built SPA calls `/api/...` too, because `frontend/.env` (committed)
sets `VITE_API_URL=/api`. Production puts both on one origin:

```
https://<host>/
  /api/...       -> Express API: JSON + /api/uploads/... files
  /assets/*      -> frontend/dist/assets/* (hashed, long cache)
  /user/auth/... -> OAuth callback URLs stay at root (API_URL base)
  /health        -> Express health check (host probe)
  /*             -> frontend/dist/index.html (SPA fallback)
```

Why one origin: the shopper refresh cookie is HttpOnly, `SameSite=Lax`, and
`Secure` when `NODE_ENV=production`. Same-origin keeps it working with no CORS
or cross-site caveats. Split sites or separate subdomains break it.

Express binds to `127.0.0.1`; run cloudflared (or nginx) on the same host and
point it at `http://127.0.0.1:5000`. A host that needs the app to listen on all
interfaces (for example Fly.io) requires revisiting that bind address.

Small code change Express needs (not written yet):

1. Put the current routes and the `/uploads` static mount into an
   `express.Router` and mount it at both `/api` and `/`. Root stays for the
   Vite dev proxy, the backend tests and the OAuth callback paths; `/api`
   is what the browser calls, including `/api/uploads/...` for images because
   `assetUrl()` prefixes `API_BASE`.
2. Serve `frontend/dist` with `express.static` (`path.join(__dirname,
   "../../frontend/dist")`) and return `index.html` for non-API GETs. The SPA
   has `/products/:id`, `/cart` and `/admin/*` routes that collide with API
   paths at root, so the fallback must skip `/api`, `/uploads`, `/user`,
   `/admin`, `/products`, `/cart` and `/health`.
3. Configure helmet's CSP for the HTML document: the default `img-src 'self'
   data:` blocks product images served from the R2 public URL. Allow
   `R2_PUBLIC_URL` in `img-src`. `connect-src 'self'` already covers `/api`.
4. Keep `/health` at root for host health checks.

The e2e stack already proves the same-origin `/api` layout: built SPA behind
the Vite preview proxy calling `/api`, with the refresh cookie working.

## Environment variables

| Variable | Needed | Production value |
| --- | --- | --- |
| `NODE_ENV` | yes | `production` (sets the Secure cookie flag and strict mailer) |
| `PORT` | host | Usually injected by the host; defaults to 5000 |
| `MONGO_URI` | yes (boot exits without it) | Atlas prod database. Prefer a separate database or cluster from dev; allow the host's outbound IPs in Atlas Network Access |
| `JWT_SECRET` | yes (boot exits without it) | Fresh long random string, not the dev value |
| `FRONTEND_URL` | yes | Public origin, `https://<host>` |
| `API_URL` | yes | Public origin, `https://<host>` (OAuth callback base) |
| `TRUST_PROXY` | recommended | `1` behind the single Cloudflare Tunnel or nginx hop; `0` when exposed directly. Do not use `true` (it trusts a client-supplied `X-Forwarded-For`); any other value fails boot |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | needed for OTP and reset in prod | Gmail `smtp.gmail.com`, `465`, app password. With no `SMTP_HOST` production refuses to send by design |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional | Only if the Google SSO button should work; add `https://<host>/user/auth/google/callback` in the Google Cloud console |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_PUBLIC_URL` | needed on hosts with ephemeral disk (`STORAGE_DRIVER` defaults to `r2` in production) | All five are required or boot fails; `STORAGE_DRIVER=local` is an explicit opt-in that logs a warning and needs a persistent disk. Reuse the existing bucket or make a new one |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed only | For the one-time `npm run seed:admin`; not needed by the running service |
| `VITE_API_URL` | not set | Built SPA reads `/api` from `frontend/.env` |

## Step list

1. Owner picks the host and the email route (Gmail SMTP on a host that allows
   it, or a separate task to move the mailer to an HTTP email API), and decides
   the production database (separate Atlas database or cluster, fresh creds).
2. Implement the single-origin change in `backend/src/app.js` with a small
   test (serves `/`, `/api/health` and the SPA fallback), keep the backend suite,
   lint, Vitest and e2e green.
3. Local production smoke test: `npm run build` in `frontend/`; from
   `backend/` start `NODE_ENV=production node src/server.js`; open
   `http://localhost:5000/`, check `/api/products`, sign in and hard-reload.
4. External setup: Atlas prod database and network access for the host's
   outbound IPs; Gmail app password; R2 keys; OAuth redirect URLs if enabled.
5. Set the env vars above on the host, with a fresh JWT secret and admin
   password. Node 24.
6. Seed once against the production database: `npm run seed:admin`, then
   `seed:categories`, `seed:catalog` and demo users if wanted. On Render Free
   there is no shell or one-off job, so run these from the laptop with
   `backend/.env` pointed at the prod database.
7. Deploy: build `npm ci --prefix backend && npm ci --prefix frontend &&
   npm run build --prefix frontend`, start `node backend/src/server.js` from
   the repo root, health check `/health`.
8. Verify live: `/` loads the SPA, `/api/products` returns 200, signup OTP
   mail arrives, sign-in plus hard reload keeps the session, admin login and
   order view work, product images load from R2, console clean at 390 and
   1280 px. Record host, URL and any changes in PENDING section 26.

## Risks and notes

- The Samsung press photos in the catalogue are for the learning demo only;
  the README says replace them before a public deployment.
- Render Free and Railway Free are hobby/preview tiers, not production tiers;
  expect cold starts and sleeps.
- Fly.io SMTP and lap801 home-connection SMTP are assumptions until tested.
- Free PaaS hosts have ephemeral disk, so local uploads need R2.

## Sources

- Render free tier: https://render.com/docs/free (checked 15 Dec 2026)
- Render SMTP change: https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports
- Railway pricing: https://docs.railway.com/pricing (checked 15 Dec 2026)
- Fly.io pricing: https://docs.fly.io/about/pricing (checked 15 Dec 2026)
- Fly.io SMTP troubleshooting note: https://docs.fly.io/getting-started/troubleshooting
