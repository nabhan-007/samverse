# Go live — VS Code port forwarding

Goal: open the app from a phone or another machine, and have OTP + SSO redirects
come back to the right place.

**One public URL.** The frontend dev server proxies `/api/*` to Express, so the
browser only ever talks to the 5173 tunnel. One origin means one tunnel warning,
no CORS, and the OAuth state cookie stays same-site.

## 1. Start both servers

```powershell
cd backend  ; npm run dev     # 5000, local only
cd frontend ; npm run dev     # 5173, the public one
```

MongoDB stays local. Only 5173 needs forwarding.

## 2. Forward the port

Port forwarding is built into VS Code (Microsoft dev tunnels) — no extension to
install. It only works from a **local** window, which is what we have.

1. Open the **Ports** view in the Panel: `Ctrl+Shift+P` → `Ports: Focus on Ports View`.
2. Click **Forward a Port** and enter `5173`.
   The first forward asks you to sign in with GitHub — use `nabhan-007`.
3. Right-click the row → **Port Visibility → Public**. Private requires the
   reviewer to sign into *your* GitHub account, which they cannot.
4. Copy the **Forwarded Address**: `https://<id>-5173.<region>.devtunnels.ms`.
   The id is random per machine and the region segment varies, so copy what the
   panel shows, don't type it.

Forwarding 5000 as well is optional, and only for checking the API directly. The
app never calls it.

**The reviewer will see a Microsoft warning page first** ("You are about to
connect to a developer tunnel…"). It appears once per tunnel per browser. Tell
them to click **Continue**; if the page is blank afterwards, refresh once.

## 3. Point the app at the forwarded URL

`backend/.env`:

```
API_URL=https://<id>-5173.<region>.devtunnels.ms/api
FRONTEND_URL=https://<id>-5173.<region>.devtunnels.ms
```

`frontend/.env`:

```
VITE_API_URL=/api
```

Restart both dev servers after editing `.env` — Vite only reads `VITE_*` at boot,
and `node --watch` does not reload `.env` either.

Why `/api` and not the 5000 tunnel: `vite.config.js` proxies `/api` to
`http://localhost:5000` and strips the prefix. `API_URL` therefore also carries
`/api`, so the OAuth callback comes back through the same public origin.

`vite.config.js` already lists `server.allowedHosts: [".devtunnels.ms"]`. Without
it Vite answers `Blocked request. This host is not allowed.` on the tunnel URL.

## 4. OAuth redirect URIs

Each provider must have the exact callback registered. With the proxy in place
the callbacks live on the 5173 origin:

```
https://<id>-5173.<region>.devtunnels.ms/api/user/auth/google/callback
https://<id>-5173.<region>.devtunnels.ms/api/user/auth/facebook/callback
```

Keep the localhost entries registered too, so the app still works without a tunnel:

```
http://localhost:5173/api/user/auth/google/callback
http://localhost:5173/api/user/auth/facebook/callback
```

- Google: Cloud console → APIs & Services → Credentials → the OAuth 2.0 client →
  Authorized redirect URIs.
- Facebook: Meta for Developers → your app → Facebook Login → Settings →
  Valid OAuth Redirect URIs.

The tunnel id changes when the machine name or tunnel changes, so a forwarded
callback can go stale. Re-copy the addresses and update both consoles, or demo
SSO on localhost and the tunnel for everything else.

## 5. Check it

1. Open the forwarded **5173** URL. Accept the warning.
2. Sign up with a real email, confirm the code arrives.
3. Sign in, open `/profile`, add an address.
4. Sign in at `/admin/login` and block/unblock that user.
5. Click **Continue with Google** and finish the round trip, then repeat with
   **Continue with Facebook**.
6. If a request fails with `Network Error`, the frontend was not restarted after
   `frontend/.env` changed.
7. `Blocked request. This host is not allowed.` means `allowedHosts` in
   `vite.config.js` lost its `.devtunnels.ms` entry, or the dev server was not
   restarted after that edit.
8. `redirect_uri_mismatch` means the tunnel callback is not in the provider
   console yet.

## 6. CORS

Not needed any more: the browser only calls the 5173 origin. `app.use(cors())` is
still open in `app.js`, which keeps direct calls to `:5000` working during
development. If you lock it down, keep the forwarded origin out of it — the
proxy makes the request server-side.
