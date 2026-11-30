# Samverse

A Samsung-style e-commerce storefront built as the Brototype **Module 16** exam
project. MERN stack: React on the front, Express and MongoDB behind it.

Two audiences share one codebase. Shoppers browse the storefront, create an
account with a code emailed to them, sign in with a password or with Google /
Facebook, and keep their profile and delivery addresses up to date. Staff sign in
at `/admin` and manage those accounts — search them, page through them, open one
to see and edit its details, block or unblock it, delete it.

## What the five exam portals map to

| Portal            | What is there                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- |
| Git setup         | `main` ← `week-1` ← feature branches, squash-merged block by block                                              |
| Admin side        | `/admin/login`, `/admin/users`, `/admin/users/:id`, `/admin/account` — server-side search, pagination, latest-first sort, block/unblock with confirmation, user detail with name/phone edit, change email/password |
| User side         | `/` home, signup with OTP, login, Google + Facebook SSO, forgot password, profile, addresses                        |
| Project structure | `backend/src/{routes,controllers,services,models,middlewares,validators,utils}`                                     |
| Go live           | VS Code port forwarding — see `docs/PORT-FORWARDING.md`                                                             |

## Stack

| Layer    | Tools                                                    |
| -------- | -------------------------------------------------------- |
| Frontend | React 19, Vite 8, Tailwind 4, React Router 7, axios      |
| Backend  | Express 4, Mongoose 9, JWT, bcryptjs, nodemailer, multer |
| Database | MongoDB, local at `127.0.0.1:27017/samverse`             |

## Run it

```powershell
# MongoDB must be running first
Get-Service MongoDB

cd backend
npm install
npm run dev            # http://localhost:5000

cd frontend
npm install
npm run dev            # http://localhost:5173
```

First run only — create the staff account and some rows to page through:

```powershell
cd backend
node src/utils/seedAdmin.js
node src/utils/seedDemoUsers.js
```

`seedDemoUsers.js` adds 9 filler rows (`demo1…demo9@samverse.test`, password
`Test@1234`) so the admin table has a second page; they are not part of the demo.
This machine's database holds only `royjack032@gmail.com` and
`teengeeks3@gmail.com` right now.

Copy `backend/.env.example` to `backend/.env` and fill in the SMTP and OAuth keys.
Without them the app still runs: codes print in the backend terminal and the SSO
buttons report that sign-in is not configured.

## Demo logins

| Who            | Email                    | Password     |
| -------------- | ------------------------ | ------------ |
| Admin          | `admin@samverse.in`      | `Admin@1234` |
| Shopper        | `royjack032@gmail.com`   | `Test@1234`  |
| Shopper (SSO)  | `teengeeks3@gmail.com`   | Google       |

## Documentation

| File                                                       | Read it for                                                                  |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `docs/PROJECT-GUIDE.md`                                    | how the whole project is put together — architecture, data model, every flow |
| `docs/STUDY-NOTES.md`                                      | answers to give in the review                                                |
| `docs/PORT-FORWARDING.md`                                  | making the project reachable for the reviewer                                |
| `FromHub/Module 16/Learnings/Project-RAW/FIGMA-CHANGES.md` | every deliberate deviation from the Figma file                               |
