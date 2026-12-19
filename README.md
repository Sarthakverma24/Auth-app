# Creators.app: sign-up and sign-in

A web app for creators to register and sign in, built from the "01 — Creator Registration & Login" flow in the Figma file. It is a separate project from labelGenerator.

**Stack:** React + Vite + TypeScript (web), Fastify + TypeScript (API), Postgres (Docker).

## Status

| Phase | What | State |
|---|---|---|
| 1 | Foundation, **Google sign-in**, sessions, profile (name + cropped photo), "Here's your website" screen | Done |
| 2 | Email + password, sign-up with an emailed 6-digit code, forgot / reset password | Done |
| 3 | Email one-time code (OTP) sign-in, no password needed | Done |
| 4 | Phone number sign-in with a **fake** SMS provider (any code works), demo accounts only | Done |

## Paid services we are deliberately not using

These are part of the full design but cost money, so they are **not** wired in. Whoever takes this to production needs to decide on them.

- **Sign in with Apple** needs an Apple Developer Program membership (about US$99 a year). It is left out of the sign-in screen. Apple also requires it on iOS apps that offer other social logins, so add it before shipping a native iOS app.
- **SMS one-time codes** need a paid SMS provider (for example Twilio or MSG91; in India, DLT registration also applies). Phone sign-in therefore uses a **fake** provider so the flow can be shown, and every screen that uses it says it is a demo. Swapping in a real provider means writing one class that implements `SmsProvider` (`server/src/sms.ts`) plus keys; the phone routes would then also need real (non-demo) account handling, which is deliberately left unwritten.

Free pieces: Google sign-in, Postgres, the haveibeenpwned password check, and (in development) Mailpit for catching emails. Sending real email in production needs an SMTP sender such as Resend's free tier, Amazon SES, or Gmail SMTP; set `SMTP_URL` and `MAIL_FROM` (and set up SPF/DKIM on your domain so messages are not marked as spam).

## Run it

You need Node 22+ and Docker Desktop.

```powershell
npm install
Copy-Item .env.example .env
npm run db:up
npm run dev
```

Open http://localhost:5273. The API runs on 127.0.0.1:3001, and the web dev server forwards `/api` to it, so the browser only ever talks to one origin.

`npm run db:up` starts Postgres and **Mailpit**. Mailpit catches every email the app sends (sign-up codes, reset links) and shows them at http://localhost:8025, so you can try the email flows without sending anything for real.

### Try the email flows

1. On the sign-in screen enter a new email address, then a password of at least 10 characters.
2. Open http://localhost:8025, copy the 6-digit code, and enter it.
3. For "Forgot password?" on a returning account, open the reset email in Mailpit and click the link.
4. For code sign-in, enter a returning email, press **Email me a sign-in code instead**, and copy the code from Mailpit.

### Try phone sign-in (demo)

Set `SMS_PROVIDER=fake` in `.env` and restart `npm run dev` (the default is `none`, which hides the feature). On the sign-in screen press **Use Mobile Number**, enter a number with its country code (for example `+91 98765 43210`), and type **any 6 digits**. No text message is sent. Everything on this path shows a "Demo mode" notice.

### Turn on Google sign-in

1. In [Google Cloud Console](https://console.cloud.google.com/) go to **APIs & Services > Credentials > Create credentials > OAuth client ID**, type **Web application**.
2. Under **Authorized JavaScript origins** add `http://localhost:5273`. (Configure the OAuth consent screen first if asked.)
3. Copy the client ID into `GOOGLE_CLIENT_ID` in `.env`, then restart `npm run dev`.

Until the client ID is set, the sign-in screen shows a notice instead of the Google button. There is no client secret: the server only checks the signed ID token against your client ID.

### Other commands

```powershell
npm test          # API tests (needs the database from `npm run db:up`)
npm run typecheck # both packages
npm run build     # production build; `npm start` then serves API + web on one port
                  # (set NODE_ENV=production and WEB_ORIGIN=https://your-domain first)
npm run db:down   # stop the database
```

Profile photos are stored under `server/data/avatars` (git-ignored). Tests use a separate database, `creators_test`, and wipe it each run.

## Deploy on Railway

One Railway service runs the API and serves the built web app, with Railway's Postgres beside it. [railway.json](railway.json) already holds the build and start commands and the `/api/health` check.

1. Push the repo to GitHub. In Railway choose **New Project → Deploy from GitHub repo**.
2. In the same project add **+ New → Database → PostgreSQL**.
3. On the app service open **Settings → Networking → Generate Domain**. This is your public `https://` address.
4. On the app service add a **Volume** mounted at `/data`. Profile photos are files, and without a volume they disappear on every deploy.
5. Add these variables to the app service:

   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `HOST` | `0.0.0.0` |
   | `TRUST_PROXY` | `true` (so rate limits see real client addresses) |
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
   | `WEB_ORIGIN` | your generated `https://…` address, with no trailing slash |
   | `APP_SECRET` | a long random value: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"` |
   | `DATA_DIR` | `/data` |
   | `GOOGLE_CLIENT_ID` | your OAuth client ID |
   | `MAIL_FROM` | for example `Creators.app <you@your-domain>` |
   | `RESEND_API_KEY` **or** `BREVO_API_KEY` | see "Sending email" below |
   | `VITE_CONTACT_EMAIL` | the contact address for the privacy and terms pages (public) |

6. In Google Cloud Console add the Railway address under **Authorized JavaScript origins**. If you publish the consent screen, use `https://<address>/privacy` and `/terms` as its policy links (Google also wants those on a domain you have verified).

Migrations run automatically on start. The server refuses to start in production if `WEB_ORIGIN` is not https, `APP_SECRET` is a placeholder, no email sender is configured, or the fake SMS provider is on.

**Phone sign-in is off on the live site.** The demo phone login accepts any code, so the server refuses to run it in production on purpose. The button shows greyed out with a "paid SMS provider" note.

### Sending email

The verification and sign-in codes need real email. Railway blocks outbound SMTP on its lower plans, so the app can send over HTTPS instead: set `RESEND_API_KEY` or `BREVO_API_KEY` (only one).

- **Resend** is the simplest, but it only delivers to other people once you have verified a domain you own.
- **Brevo** lets you verify a single sender address without a domain, but mail sent "from" a `gmail.com` address often lands in spam. A domain you own is better for both.

Railway's pricing and limits change, so check its pricing page before you rely on a free allowance.

## How sign-in works

1. The page asks the API for a single-use **nonce**. The API keeps it in an HttpOnly cookie and the page hands it to Google.
2. Google returns a signed **ID token**. The page sends it to `POST /api/auth/google`.
3. The API verifies the signature, issuer, expiry, audience (our client ID) **and that the token's nonce matches the cookie**. It requires `email_verified`.
4. It finds or creates the user, then issues a random session token in an HttpOnly, SameSite=Lax cookie (`__Host-` prefixed and Secure in production). Only a SHA-256 of the token is stored.

Sessions end after 7 idle days or 30 days in total, can be revoked by deleting the row, and stop working as soon as an account is disabled.

## How email sign-in works

1. **Identify:** the app asks whether the email has an account (`POST /api/auth/identify`) and shows either the password screen or "Create a password".
2. **Sign up:** `POST /api/auth/register` checks the password, creates an *unverified* account, and emails a 6-digit code. Nobody is signed in yet, and an unverified account cannot log in.
3. **Verify:** `POST /api/auth/verify-email` with the code verifies the email and signs the person in. Codes last 10 minutes, work once, and die after 5 wrong guesses. Only an HMAC of each code is stored.
4. **Log in:** `POST /api/auth/login`. Wrong password, unknown email, unverified account, Google-only account and disabled account all return the identical `invalid_login`.
5. **Forgot password:** `POST /api/auth/forgot-password` always answers `ok`. If the account exists, a one-time link (valid 30 minutes) is emailed; the token is after `#` in the link so it never reaches a server log or `Referer`. Resetting signs the person out everywhere and sends a "your password was changed" email. A Google-only account can use this to add a password.

6. **Sign in with an emailed code (no password):** `POST /api/auth/login-code` always answers `ok`; only a *verified, active* account is sent a 6-digit code (a half-finished sign-up or unknown address gets nothing). `POST /api/auth/login-code/verify` checks it and signs the person in. It uses the same code system as sign-up (10 minutes, once, 5 guesses, 1 per minute, 5 per hour) but a separate purpose, so a sign-up code can never be used to sign in or the reverse. A Google-only account can use this too. Every failure returns the identical `invalid_code`, including "locked".

Passwords: at least 10 characters (up to 128, Unicode and spaces fine), stored with Argon2id. Common and guessable passwords and ones that appear in known breaches are refused. The breach check sends only the first 5 characters of the password's SHA-1 hash to haveibeenpwned.com (k-anonymity) and is skipped if that service is unreachable. Turn it off with `PWNED_CHECK=false`.

## Security measures in Phase 2

| Risk | What the code does |
|---|---|
| Password guessing | Argon2id; 5 failures per email + address per 15 minutes (then even the right password waits), 50 per address; per-route rate limits |
| Account enumeration | Identical `invalid_login` for every failure and a dummy hash check so timing matches; forgot-password, resend and bad-code answers never reveal whether an account exists. **Exception:** `identify` must reveal it for the two-screen design, so it is rate-limited. |
| Email code brute force | 6 digits, 10 minutes, 5 attempts then destroyed, one active code per address, 1 per minute and 5 per hour |
| Reset link theft | Random 256-bit token, only its hash stored, single use, 30 minutes, older links cancelled, token kept in the URL fragment and removed from the address bar by the page; link built from `WEB_ORIGIN`, never the `Host` header |
| Account takeover after reset | All sessions are deleted and a change notice is emailed |
| Pre-hijacking | A verified account is never changed by sign-up. A sign-up for an unverified address overwrites the earlier one, and only the inbox owner can finish it. Signing in with Google takes over an unverified account and wipes its password. |
| Weak or leaked passwords | Length rule, common-password and "contains your email name" checks, breach lookup |
| Caching | `Cache-Control: no-store` on every API response except avatars |
| Secrets in logs | Audit log and request logs never contain codes, tokens or passwords (tests check this) |

## How phone sign-in (demo) works

1. `POST /api/auth/phone/start` and `POST /api/auth/phone/verify` talk to an `SmsProvider`. The only one is the fake: it sends nothing and accepts any 6-digit code.
2. A number must include its country code (E.164, `+` then 8 to 15 digits); spaces, dashes and brackets are ignored. Nothing is guessed.
3. Signing in creates (or reuses) a **demo account**: `is_demo = true`, no email, no password, phone stored as `demo:+<number>`. The page shows a "Demo mode" bar for as long as a demo account is signed in. The API only ever returns the last 4 digits of the number.
4. With `SMS_PROVIDER=none` (the default) both routes answer 404 and the "Use Mobile Number" label stays greyed out.

## Security measures in Phase 4

Because **any** code works, anyone who knows a number can sign into that number's demo account. That is acceptable only because demo accounts hold nothing real, and the rest of this table is about making sure they can never touch anything real.

| Risk | What the code does |
|---|---|
| The fake provider reaching production | Refused in three places: the config loader, `createSmsProvider`, and `buildApp` (so skipping one check is not enough). Tests cover each. |
| Demo accounts mixing with real ones | A database constraint (`users_demo_isolated`): a demo account must have no email, no verified email, no password and a `demo:` phone; a real account can never use the `demo:` prefix. Email and Google sign-in look up by email, so they cannot reach a demo account. Tests try to break the constraint with direct SQL. |
| Taking over a demo account into a real one | The profile call ignores `email` and `isDemo` fields (tested); there is no other route that sets either |
| Mistaking demo for real | `/api/auth/config` reports `demo`; the phone screens and a site-wide bar say "Demo mode" |
| Texting or signing in the wrong person | A country code is required and nothing is guessed; full-width digits are normalised |
| Text-message pumping (a real provider's cost risk) | At most 5 sends per number per hour and 30 per address per hour, on top of the per-route limit. The fake sends nothing, but the limit is already in place for a real provider. |
| Guessing the code (matters once a real provider exists) | 10 verify attempts per address + number and 50 per address every 15 minutes, counted before the check |
| Mass-making demo accounts | 5 new demo accounts per address per hour; signing back into an existing one is not counted |
| Leaking the number | Audit log holds no phone number (tested); `/api/me` returns only `•••• 1234` |
| Disabled accounts | Refused with the same `invalid_code` |

Limits of the demo: there is no way to add a real email or Google account to a demo account, and no way to convert it. If you move to a real provider, existing demo accounts should be deleted, not migrated.

## Security measures in Phase 3

| Risk | What the code does |
|---|---|
| Guessing a sign-in code | 1 in a million per try, 5 tries per code, at most 5 codes an hour per email, plus 10 verify attempts per address + email and 50 per address every 15 minutes |
| Inbox flooding | Server-side 1 email per minute and 5 per hour per address, however often the endpoint is called |
| Enumeration | `login-code` answers `ok` for every address; wrong, expired, used-up and locked codes all return the same error. **Note:** a verified account can still be detected through `identify` (see Phase 2). |
| Signing into someone's half-finished sign-up | Only verified, active accounts get a code and can use one; sign-up and sign-in codes are separate purposes |
| Replay | A code works once; asking for a new one cancels the old one |
| Code theft from the database | Only an HMAC (keyed with `APP_SECRET`) is stored; the audit log never holds codes |
| Disabled accounts | No code is sent and a code already sent is refused |

Known trade-off: someone who knows an email can use up its 5 guesses and make that one code stop working, so the owner has to ask for a new one (after the 1-minute wait). It cannot let them in.

## Security measures in Phase 1

| Risk | What the code does |
|---|---|
| Stolen or replayed Google token | Audience check plus single-use nonce bound to the browser |
| Session theft from the database | Only token hashes stored |
| Session theft from the browser | HttpOnly cookie, never in `localStorage`; no tokens in URLs |
| Session fixation | A fresh random token on every sign-in |
| CSRF | SameSite=Lax cookie **and** every state-changing request must carry our exact `Origin` |
| Account pre-hijacking | If an unverified account already has the email, Google sign-in takes it over: marks it verified, wipes any password, ends its sessions |
| Privilege escalation | Role is set only by the server (`CREATOR`); the profile call ignores extra fields |
| Brute force and abuse | Rate limits per IP (strict on auth routes) and request size limits |
| Malicious uploads | Type decided from the file's bytes, 2 MB and pixel limits, re-encoded to WebP (drops EXIF/GPS and hidden data), random file names, `nosniff` |
| XSS | Everything is rendered as text by React; strict CSP and `frame-ancestors 'none'`; site customisation accepts only a fixed colour format, theme and layout |
| IDOR | User id always comes from the session, never the request |
| Information leaks | Errors are short codes; logs redact cookies; an audit log records sign-ins and failures with no secrets |
| Production safety | The server refuses to start in production unless `WEB_ORIGIN` is https; HSTS and Secure cookies are on |

### Known limits (fix before real traffic)

- Rate-limit and login-failure counters are in memory: they reset on restart and are per server. Move them to Redis or Postgres before running more than one instance.
- A distributed guessing attack (many addresses, one account) is slowed by Argon2id but not stopped. Add a CAPTCHA (for example Cloudflare Turnstile) after repeated failures before real traffic.
- Setting `APP_SECRET` to the `dev-only` placeholder is refused in production; rotating it invalidates any pending email codes (harmless).
- There is no "change password" or "sign out everywhere" screen yet.
- Run behind HTTPS and set `TRUST_PROXY=true` only if a reverse proxy you control sits in front, so client IPs are real.
- No account deletion or session list yet.
- Real SMS sign-in is not implemented (paid service). The `SmsProvider` interface and rate limits are ready for it, but the account lookup for real phone numbers still has to be written and reviewed.
- The dashboard and the public creator website are placeholders.

## Layout

```
server/   Fastify API, SQL migrations (server/migrations), tests
web/      React app (one page per screen in the Figma flow)
compose.yaml   Postgres on 127.0.0.1:5433, Mailpit on 127.0.0.1:1025 (SMTP) and :8025 (inbox)
```
