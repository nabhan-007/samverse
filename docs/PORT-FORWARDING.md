# Go live — VS Code port forwarding

Goal: open the app from a phone or another machine, and have OTP + SSO redirects
come back to the right place.

## 1. Start both servers

```powershell
cd backend  ; npm run dev     # 5000
cd frontend ; npm run dev     # 5173
```

MongoDB stays local. Only 5000 and 5173 need forwarding.

## 2. Forward the ports

Port forwarding is built into VS Code (Microsoft dev tunnels) — no extension to
install. It only works from a **local** window, which is what we have.

1. Open the **Ports** view in the Panel: `Ctrl+Shift+P` → `Ports: Focus on Ports View`.
2. Click **Forward a Port** and enter `5000`. Repeat for `5173`.
   The first forward asks you to sign in with GitHub — use `nabhan-007`.
3. Right-click each row → **Port Visibility → Public**. Private requires the
   reviewer to sign into *your* GitHub account, which they cannot.
4. Copy each **Forwarded Address**. It looks like
   `https://<id>-5173.<region>.devtunnels.ms` — the id is random per machine and
   the region segment varies, so copy what the panel shows, don't type it.

Public ports need no sign-in, so anyone with the link opens the app.

## 3. Point the app at the forwarded URLs

Use the exact addresses the Ports view shows. Example shape:

`backend/.env`:

```
API_URL=https://<id>-5000.<region>.devtunnels.ms
FRONTEND_URL=https://<id>-5173.<region>.devtunnels.ms
```

`frontend/.env` (create it):

```
VITE_API_URL=https://<id>-5000.<region>.devtunnels.ms
```

Restart both dev servers after editing `.env` — Vite only reads `VITE_*` at boot,
and `node --watch` does not reload `.env` either.

`vite.config.js` already lists `server.allowedHosts: [".devtunnels.ms"]`. Without
it Vite answers `Blocked request. This host is not allowed.` on the tunnel URL.

## 4. OAuth redirect URIs

Each provider must have the exact callback registered. `API_URL` decides which
one is used, so register the pair you are about to demo:

```
http://localhost:5000/user/auth/google/callback
https://<id>-5000.<region>.devtunnels.ms/user/auth/google/callback
http://localhost:5000/user/auth/facebook/callback
https://<id>-5000.<region>.devtunnels.ms/user/auth/facebook/callback
```

Both can be registered at once — Google keeps a list, Meta keeps a list.

The tunnel id is regenerated when the machine name or tunnel changes, so the
forwarded callback goes stale. Re-copy the address and update both consoles
before demoing SSO through the tunnel, or demo SSO on localhost and the tunnel
for everything else.

## 5. Check it

1. Open `https://<id>-5000.<region>.devtunnels.ms/health` first. `{"ok":true,"service":"samverse-api"}`
   means the tunnel reaches Express; a GitHub sign-in page means the port is
   still Private.
2. Open the forwarded **5173** URL on your phone.
3. Sign up with a real email, confirm the code arrives.
4. Sign in, open `/profile`, add an address.
5. Sign in at `/admin/login` and block/unblock that user.
6. If a request fails with CORS or `Network Error`, the `VITE_API_URL` value is
   wrong or the backend was not restarted.
7. `Blocked request. This host is not allowed.` means `allowedHosts` in
   `vite.config.js` lost its `.devtunnels.ms` entry, or the dev server was not
   restarted after that edit.

## 6. CORS

`app.use(cors())` currently allows every origin, which is what makes the
forwarded host work. If you later lock it down, add the forwarded origin to the
allow list or the browser will block every call.
