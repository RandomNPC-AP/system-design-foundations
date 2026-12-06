---
slug: f07-auth-and-security
id: F07
title: "Auth & Trust Basics: Sessions vs. JWT, OAuth2, HTTPS, Basic Rate Limits"
phase: 0
bridges_to: mastery-24-api-gateway-rate-limiter (roadmap says "–"; see Open questions)
---

# F07: Auth & Trust Basics

Summary line for the chapter header: *How a server learns who you are once, remembers it on every request, lets you take it back, and keeps guessers slow.*

All speeds, capacities and latencies are **indicative** toy numbers. Hostnames use the reserved `campus.example` domain. Toy user: Maya, user id `42`, on a campus portal with 3 stateless servers behind a load balancer and a shared session store (exactly F03's setup).

**Scope (batch non-overlap).** This chapter owns authentication vs authorization (401 vs 403), password storage (salted, deliberately slow hashing), server-side sessions and cookie flags, JWTs (signed not encrypted, expiry, the revocation problem, access + refresh tokens), the OAuth2 authorization-code flow at intuition level with scopes (OpenID Connect gets one mention), why credentials only travel over HTTPS, and a basic fixed-window login limit with its window-edge burst. It does not re-teach TLS handshakes or certificates (F01: referenced only), load balancers or sticky sessions (F03: referenced only), REST or API styles (F02), token bucket, sliding windows, distributed limiting or API gateways (F33 / Mastery M24: "token bucket" is named once as the next step), or the maths inside hashes and signatures.

---

## Tab 1: Learn

### Before You Start

1. **F01: How a Request Travels.** HTTPS encrypts a request so nobody on café Wi-Fi can read it. Everything here assumes passwords, cookies and tokens only ever travel inside that encryption.
2. **F03: Scaling 101.** Stateless servers keep your session in a shared session store, found by a session id in your cookie. This chapter explains what that id is, how it is protected, and the alternative that needs no store.
3. **CS basics: hash functions.** A hash turns any input into a fixed-size fingerprint (`"sunshine"` → `a4c1…`), and you can't run it backwards to get the input.

### Everyday Analogy

At a hotel, the front desk checks your ID once, then either writes you in its guest book and checks the book every time you ask for something (a session), or gives you a tamper-proof signed wristband any staff member can check on sight without calling the desk (a JWT), which can't be taken back until it expires. A valet key starts your car but won't open the trunk (an OAuth scope), and the desk refuses more than 5 wrong room-number guesses a minute (a rate limit). The analogy breaks down on copying: a wristband is hard to copy, but a token is just text, so anyone who copies it *is* you until it stops working.

### Why This Exists

**Problem.** HTTP forgets you between requests: each one arrives as a stranger. A server must learn who sent it, decide what that person may do, and keep out password guessers and token thieves, without making every request slow.

**Fix.** Check the password once against a slow, salted hash, then hand out a ticket: a random session id the servers look up in a shared store, or a signed token (JWT) any server can verify alone. "Log in with Google" (OAuth2) lets a trusted service do the password check so the app never sees it. Cap login attempts so guessing takes days, not seconds.

**When not to use it.** Don't build login and password storage yourself when a framework or managed identity service fits. Don't pick long-lived JWTs when access must be cut off at once: a session lookup costs about a millisecond.

*(≈130 words.)*

### Follow One Request (StepTrace)

Toy setup: Maya (user `42`) logs into `portal.campus.example`. Passwords are hashed with bcrypt tuned to about 100 ms per hash (indicative). Session store lookup ≈ 1 ms (indicative).

| # | label | detail |
|---|---|---|
| 1 | Send the password | `POST /login` with `maya@campus.example` and her password, over HTTPS (F01), so nobody on the Wi-Fi can read it. |
| 2 | Check the hash | Server A reads her row: salt `x7Qp…` and a bcrypt hash. It hashes the typed password with that salt (about 100 ms, on purpose) and compares: match. The plain password is never stored. |
| 3 | Hand out a ticket | A makes a random 128-bit session id, stores `sid → user 42, expires 10:30` in the session store, and replies `Set-Cookie: sid=…; HttpOnly; Secure; SameSite=Lax`. |
| 4 | Ask for grades | `GET /grades/42` lands on server B. B looks up the cookie's id: 1 lookup, about 1 ms → user 42 (who). Grades 42 are Maya's → `200 OK` (allowed). `GET /grades/43` → `403 Forbidden`; no cookie at all → `401`. |
| 5 | Log out | The server deletes the session row. The next request with the old cookie finds nothing → `401`, at once. A JWT would keep working until its expiry, say up to 15 min. |

### Step-by-Step Building Blocks (ConceptCardGroup, 8 cards)

1. **Authentication vs authorization**
   - *definition:* <Term>Authentication</Term> answers "who are you?" (password, session, token). <Term>Authorization</Term> answers "what may you do?" (Maya may read her own grades, not anyone else's). Failing the first is `401`; failing the second is `403`.
   - *example:* Three requests to `/grades/43`: no cookie → `401` (we don't know who you are). Maya's valid cookie → `403` (we know it's user 42; record 43 isn't hers). The registrar's cookie (role `staff`) → `200`. Same URL, three answers, two separate checks.
   - *gotcha:* `401`'s official name is "Unauthorized", but it means *unauthenticated*: "log in first". Logging in again never fixes a `403`. And checking authorization on the screen only (hiding the button) is not a check: the server must refuse the request itself.

2. **Storing passwords: a deliberately slow hash**
   - *definition:* <Term>Password hashing</Term> stores a one-way fingerprint of the password, never the password itself. At login you hash what was typed and compare. For passwords the hash must be *slow on purpose*: bcrypt or Argon2, with a cost setting you raise as hardware gets faster.
   - *example:* A database leaks and the attacker guesses offline. An 8-letter lowercase password has 26⁸ = 208,827,064,576 possibilities. With a fast hash (SHA-256 on a GPU, about 1,000,000,000 guesses/s, indicative): 208,827,064,576 / 10⁹ ≈ **209 s, 3.5 minutes**. With bcrypt at about 1,000 guesses/s (indicative): ≈ 208,827,065 s ≈ **6.6 years**. Same password, a million times slower to crack.
   - *gotcha:* Slow hashing doesn't save terrible passwords: the 10,000 most common passwords take 10,000 / 1,000 = 10 s per account even with bcrypt. Also block common passwords at sign-up. The slowness costs you too: 100 ms per login is 10 logins/s per CPU core, one more reason to limit login attempts (card 8).

3. **Salt: one random value per user**
   - *definition:* A <Term>salt</Term> is a random value generated for each user, stored next to the hash, and mixed into the password before hashing. It is not secret; its job is to make every user's hash different.
   - *example:* Users 7 and 42 both chose `sunshine`. Unsalted, both rows hold the same hash, so cracking one cracks both, and one pass of a 10,000-word list checks *every* account at once (10,000 hashes total). With salts `k2Rw` and `x7Qp` the hashes differ, so the attacker must redo the list per user: 10,000 users × 10,000 words = 100,000,000 bcrypt guesses ÷ 1,000/s ≈ **27.8 hours** instead of 10 s.
   - *gotcha:* Never invent your own scheme (a fixed "pepper" string, double SHA-256, encryption). bcrypt and Argon2 generate and store the salt for you inside the hash string; use a vetted library.

4. **Server-side sessions and cookie flags**
   - *definition:* A <Term>session</Term> is the server's record that "this visitor is user 42", kept in a shared session store (F03) under a long random id. The browser holds only the id, in a cookie, and every request costs one store lookup.
   - *example:* 3 servers, 600 requests/s in total: 600 lookups/s on the store, about 1 ms each (indicative). Logging out or a ban deletes one row: the very next request gets `401`. The id is 128 random bits, so guessing someone else's is hopeless (2¹²⁸ possibilities); `sid=41` → `sid=42` would be guessable in one try.
   - *gotcha:* Whoever holds the id is you, so set three cookie flags: `Secure` (only sent over HTTPS, never in readable form on café Wi-Fi), `HttpOnly` (page JavaScript can't read it, so injected script can't steal it) and `SameSite=Lax` (not sent on most requests started by other sites). Make a new id at login, and expire idle sessions (say 30 min).

5. **JWT: a signed, readable token**
   - *definition:* A <Term>JWT</Term> (JSON Web Token) is three Base64url-encoded parts joined by dots: `header.payload.signature`. The payload carries claims such as `{"sub":"42","role":"student","exp":"10:15"}` (`exp` is really a Unix timestamp). The signature is a keyed fingerprint of the first two parts: any server holding the key can check it in microseconds, with no store lookup.
   - *example:* 3 servers, 600 requests/s: **0** store lookups to check tokens, versus 600/s with sessions. Maya edits her payload to `"role":"admin"`: the signature no longer matches, so the server answers `401`.
   - *gotcha:* Signed is not encrypted. Anyone with the token can decode and read the payload, so never put secrets in it. And it is a "bearer" token: whoever holds it is Maya, so it must only travel over HTTPS. If every server holds the signing key, a leak from any one lets an attacker mint tokens; many systems sign with a private key and verify with a public one.

6. **Expiry, revocation and refresh tokens**
   - *definition:* Servers check a JWT's signature and `exp`, nothing else, so you can't "take it back" early: a stolen token works until it expires. The usual fix: a short-lived access token (5–15 min) plus a long-lived <Term>refresh token</Term> kept in the store, which the app trades for a new access token when the old one expires and which you *can* delete.
   - *example:* 10:00 Maya gets a 15-min access token (expires 10:15) and a 30-day refresh token. 10:02 her phone is stolen; 10:03 the admin deletes the refresh token. The thief's access token still works until 10:15: **12 more minutes**, then renewal fails. Cost: 60 / 15 = 4 refreshes per user per hour; 10,000 active users × 4 / 3,600 ≈ **11.1 lookups/s**, versus 1,000/s with sessions if each user sends a request every 10 s.
   - *gotcha:* Shorter tokens shrink the window but add refreshes (1-min tokens: 60 per user per hour). A "deny list" of revoked tokens checked on every request does make revocation immediate, but that is a store lookup per request again: a session with extra steps.

7. **OAuth2: "Log in with…" without sharing the password**
   - *definition:* <Term>OAuth 2.0</Term> lets you approve an app to act for you at another service without giving the app your password. In the authorization-code flow the app sends you to the other service, you log in *there*, and the app gets back a one-time code it swaps (server to server) for an access token limited by a <Term>scope</Term>: a named permission such as `calendar.read`. OpenID Connect is a thin layer on top that also returns an ID token (a JWT saying who logged in); it is what "Log in with Google" actually uses.
   - *example:* StudyBuddy wants to read Maya's campus calendar. (1) It redirects her to `sso.campus.example` asking for `calendar.read`. (2) She types her password on the university's page only and approves. (3) She is sent back with a code valid for about a minute (indicative). (4) StudyBuddy's server swaps the code for a 1-hour token. (5) Reading the calendar → `200`; trying to delete an event → `403`: that scope was never granted.
   - *gotcha:* Ask for the fewest scopes that work: a token with `calendar.write` that leaks can delete classes. OAuth's access token says what the app may do, not who the user is; use the ID token (OpenID Connect) for login.

8. **A basic login limit: the fixed window**
   - *definition:* A <Term>fixed-window rate limit</Term> counts attempts per key (an account, or an IP address) in fixed clock windows, such as each calendar minute, and refuses the rest with `429 Too Many Requests`. The counter is a hash map entry like `login:maya:10:00 → 3` that starts at 0 each minute.
   - *example:* Limit 5 per minute per account. At most 5 × 1,440 minutes = **7,200 guesses per day**, so the 10,000 most common passwords take 10,000 / 5 = 2,000 min ≈ **33.3 hours**, versus 100 s for a script trying 100 per second (indicative). Edge flaw: 5 attempts at 10:00:59 and 5 more at 10:01:00 are all allowed: **10 attempts in 2 s**, twice the limit.
   - *gotcha:* Per-account limits miss "password spraying": one common password tried once on each of 10,000 accounts. Also limit per IP. Avoid hard lockouts ("locked after 5 failures"): an attacker can then lock any student out on purpose. Smoothing the edge burst is the job of a token bucket (F33).

### Common Beginner Myths

- **Myth: "A JWT is encrypted, so its payload is private."** It is only encoded: paste one into a decoder and you read `"role":"student"` in plain text. The signature stops changes, not reading, so never put secrets in the payload.
- **Myth: "Logging out kills my JWT."** Logging out deletes the copy on your device. A copy stolen earlier keeps working until its `exp`, because servers never ask anyone; that's why access tokens last minutes, not days.
- **Myth: "SHA-256 is a secure hash, so it's fine for passwords."** It is built to be fast: about a billion guesses a second on one GPU (indicative) cracks any 8-lowercase-letter password in about 3.5 minutes. Passwords need a deliberately slow, salted hash such as bcrypt or Argon2.
- **Myth: "'Log in with Google' hands the app my Google password."** You type the password only on Google's page. The app gets a token limited to the scopes you approved, which you can revoke from your Google account without changing the password.

---

## Tab 2: Play

### Concept

"Sessions vs tokens" trade-off explorer. The top diagram shows a phone on the left, 3 app servers in the middle (behind a load balancer, as in F03) and a session/token store on the right. In `Server session` mode every request pulses an arrow from a server to the store; in `JWT` mode each server shows a small key icon (checks locally) and only occasional refresh arrows reach the store. Below it, the "login door" strip draws one 60-second window with up to 20 attempt ticks, and a second window beside it to show the edge burst. One idea: **a lookup on every request buys instant revocation; a signed token saves the lookup but can't be taken back until it expires.**

### Controls (4)

| Control | Type | Range / options | Default | Help (1 line) |
|---|---|---|---|---|
| Mechanism | Segmented | `Server session` / `JWT` | `Server session` | How servers know who sent a request: look it up in the store, or check a signed token. |
| Requests per second | Segmented | `100` / `1,000` / `10,000` / `100,000` | `1,000` | Total requests per second across all servers. |
| Access-token lifetime | Segmented | `1 min` / `5 min` / `15 min` / `60 min` / `1 day` (values 1, 5, 15, 60, 1440 minutes) | `15 min` | How long a JWT works before it must be refreshed (ignored for server sessions). |
| Login attempts per minute | Slider | 0 to 20, step 1 (0 = no limit) | 5 | How many password tries one account gets per clock minute. |

### Model (pure `simulate()`, no randomness)

Constants (all indicative):

```
SECS_PER_REQ = 10        // each active user sends 1 request every 10 s
STORE_CAP    = 50000     // lookups per second one in-memory session store handles comfortably
ATTACKER_GPS = 100       // password guesses per second one script sends when nothing limits it
LIST         = 10000     // size of a "most common passwords" list
MIN_PER_DAY  = 1440
SEC_PER_DAY  = 86400
```

Inputs after clamping: `R ∈ {100, 1000, 10000, 100000}`, `L = max(lifetimeMin, 1)` with `lifetimeMin ∈ {1, 5, 15, 60, 1440}`, `A = clamp(round(attempts), 0, 20)`.

```
U = R * SECS_PER_REQ                       // active users; 1,000 rps ↔ 10,000 users

Server session:
  lookupsPerReq    = 1
  storeLookups     = R                     // one lookup per request, per second
  refreshPerUserHr = null                  // shown "— (sessions don't refresh)"
  exposureMin      = 0                     // shown "≈ 0 (next request)"
  savingsX         = null                  // shown "—"

JWT:
  lookupsPerReq    = 0                     // signature + exp checked on the server itself
  refreshPerSec    = U / (L * 60)          // each user refreshes once per lifetime; L >= 1
  storeLookups     = refreshPerSec         // each refresh checks the refresh token in the store
  refreshPerUserHr = 60 / L                // L >= 1
  exposureMin      = L                     // worst case: stolen right after a refresh
  savingsX         = storeLookups > 0 ? R / storeLookups : null    // = 6L with these constants

storePct = min(storeLookups / STORE_CAP * 100, 999)

Login door:
  if A == 0:  guessesPerDay = ATTACKER_GPS * SEC_PER_DAY       // 8,640,000
              listTimeSec   = LIST / ATTACKER_GPS               // 100 s
              edgeBurst     = null                              // shown "— (no limit)"
  else:       guessesPerDay = A * MIN_PER_DAY
              listTimeSec   = LIST / A * 60                     // A >= 1 here
              edgeBurst     = 2 * A                             // attempts within 2 s across a minute boundary
```

Hand checks: `R / refreshPerSec = R / (R * 10 / (60L)) = 6L`, so 15-min tokens mean 90× fewer store lookups than sessions and 1-min tokens 6×. Login: `A = 5` gives 7,200 guesses/day and 10,000 / 5 = 2,000 min = 120,000 s ≈ 33.3 h.

Metrics shown: store lookups per request; store lookups per second; store load % ; revocation window (worst case a stolen credential still works after you revoke it); refreshes per user per hour; lookups saved vs sessions; max guesses per account per day; time to try the 10,000 most common passwords on one account; worst burst at a window edge.

**Clamps, guards and display.**
- Divisions and their guards: `U / (L * 60)` and `60 / L` (L clamped to ≥ 1, so the 0-lifetime case cannot divide by zero); `R / storeLookups` (only when `storeLookups > 0`; `U ≥ 1,000` so it always is with current ranges); `LIST / A` (only evaluated when `A ≥ 1`); `/ ATTACKER_GPS`, `/ STORE_CAP` (non-zero constants).
- Every metric passes through `finite()` (non-finite becomes 0, or 999 for `storePct`).
- `storePct ≥ 100` displays as `{storePct}% (saturated)`; above 999 as `>999% (saturated)` (unreachable: the max is 200%).
- Rates: `< 1` → 2 decimals (`0.12/s`); `< 100` → 1 decimal (`11.1/s`); otherwise integer with thousands separators (`1,111/s`). Percent: `< 0.01` → `<0.01%`; `< 10` → 1 decimal (`2.2%`); otherwise integer (`33%`).
- Durations: `< 120 s` → seconds; `< 120 min` → minutes; `< 48 h` → hours with 1 decimal; otherwise days with 1 decimal. Revocation window for `L = 1440` displays as `up to 24 h (1,440 min)`.

### Presets (3)

| Name | Mechanism | Requests/s | Lifetime | Login limit | Expected output (arithmetic) |
|---|---|---|---|---|---|
| Campus portal on sessions | Server session | 1,000 | 15 min (ignored) | 5/min | Lookups per request **1**; store **1,000/s**; load 1,000 / 50,000 = **2.0%**; revocation **≈ 0 (next request)**; refreshes **—**; saved **—**. Login: 5 × 1,440 = **7,200 guesses/day**; list 10,000 / 5 = 2,000 min = **33.3 h**; edge burst **10 in 2 s** |
| Big app, 15-minute JWTs | JWT | 100,000 | 15 min | 5/min | U = 1,000,000 users. Lookups per request **0**; store 1,000,000 / 900 = **1,111/s**; load 1,111.1 / 50,000 = **2.2%**; revocation **up to 15 min**; refreshes 60 / 15 = **4 per user per hour**; saved 100,000 / 1,111.1 = **90×**. Login as above: **7,200/day**, **33.3 h**, **10 in 2 s** |
| Day-long tokens, no login limit | JWT | 1,000 | 1 day | 0 (off) | U = 10,000. Lookups per request **0**; store 10,000 / 86,400 = **0.12/s**; load **<0.01%**; revocation **up to 24 h (1,440 min)**; refreshes 60 / 1,440 = **0.04 per user per hour** (about 1 a day); saved 1,000 / 0.1157 = **8,640×**. Login: 100 × 86,400 = **8,640,000 guesses/day**; list 10,000 / 100 = **100 s**; edge burst **— (no limit)** |

### Try This in 60 Seconds (3 missions)

1. Load **Campus portal on sessions** and set Requests per second to `100,000`: store lookups jump 1,000 → 100,000/s and load 2.0% → **200% (saturated)**; now switch Mechanism to `JWT` and load falls to 2.2% (1,111/s), but the revocation window grows from ≈ 0 to up to 15 min.
2. Load **Big app, 15-minute JWTs** and set Access-token lifetime to `1 min`: the revocation window shrinks 15 → 1 min, but refreshes rise 1,111 → 16,667/s (load 2.2% → 33%), each user refreshes 4 → 60 times an hour, and the saving over sessions drops 90× → 6×.
3. Load **Day-long tokens, no login limit** and set Login attempts per minute to `5`: guesses per day fall 8,640,000 → 7,200 and the common-password list goes from 100 s to 33.3 h, while the edge burst appears as 10 attempts in 2 s.

### Explain why (events, one line each)

- Server session: "Every request costs 1 store lookup: {R}/s on the session store ({storePct}% of its ~50,000/s indicative capacity). Logging out deletes the row, so a stolen session id stops working on its next request."
- Server session, `storePct ≥ 100`: "Saturated: the session store handles about 50,000 lookups/s (indicative) and is asked for {R}/s, so every request queues behind its identity check. Add store capacity, or move to short-lived tokens."
- Server session, lifetime changed: "Token lifetime only applies to JWTs; a server session lasts until it is deleted or its idle timeout ends."
- JWT: "Servers check each token's signature and expiry themselves: 0 lookups per request. The lookups moved to refreshes: {U} users × {60/L} per hour = {refreshPerSec}/s, {savingsX}× fewer than sessions."
- JWT, revocation: "A stolen access token keeps working for up to {L} min after you revoke it: servers only check the signature and `exp`, they never ask the store. Deleting the refresh token stops the next renewal, not this token."
- JWT, `L = 1440`: "Day-long access tokens: a stolen phone's token works for up to 24 h after you revoke it. Keep access tokens to 5–15 min and let a refresh token renew them."
- JWT, `L = 1`: "1-minute tokens: each user refreshes 60 times an hour ({refreshPerSec}/s across the fleet), so the store carries {storePct}% of its capacity again; you've rebuilt much of a session's cost."
- `A = 0`: "No login limit: one script can try about 100 passwords a second (indicative), so the 10,000 most common passwords are tried on an account in 100 s."
- `A ≥ 1`: "Limit {A}/min per account: at most {A × 1,440} guesses a day, so the 10,000-password list takes {listTime}."
- `A ≥ 1`, edge burst: "Fixed-window edge: {A} attempts at 10:00:59 and {A} more at 10:01:00 are all allowed, {2A} in 2 s, because the counter restarts at 0 each minute. A token bucket (F33) smooths this; the daily total is unchanged."
- `A > 10`: "{A} tries a minute is {A × 1,440} guesses a day per account; real users rarely mistype more than a few times in a row."

---

## Tab 3: Compare & Bridge

### Rule of Thumb (exactly 3 lines)

1. For a web app on your own domain, default to server sessions in a `Secure`, `HttpOnly`, `SameSite` cookie; reach for JWTs when many services or other organisations must check identity without sharing one store.
2. If you use JWTs, keep access tokens to 5–15 minutes with a revocable refresh token, and never put secrets in the payload.
3. Store passwords only with a salted bcrypt or Argon2 hash from a vetted library (or let an identity provider do it), send every credential over HTTPS, and limit login attempts per account and per IP.

### Mainstream tools (indicative; from memory, not verified against sources)

| Tool | What it is | Good at | Watch out |
|---|---|---|---|
| Auth0 / Okta (commercial) | Managed identity service: sign-up, login, "Log in with…", multi-factor | OAuth2 / OpenID Connect, social logins and MFA without writing login code | Price grows with active users; if it is down, nobody can log in; hard to leave later |
| Amazon Cognito (aws) | AWS's managed user directory and sign-in service | Cheap sign-in at scale inside AWS; issues JWTs that other AWS services accept | Some settings are fixed once a user pool is created (unverified); hosted login pages are hard to customise |
| Keycloak (oss) | Self-hosted identity server (OAuth2, OpenID Connect, SAML) | Full control, single sign-on across many internal apps, no per-user fee | You run, patch, back up and scale it yourself; it becomes the front door for every app |
| bcrypt / Argon2 libraries (oss) | Password-hashing functions in every major language | Salted, tunable slow hashes in one function call; Argon2id is OWASP's first choice | bcrypt only uses the first 72 bytes of a password; measure the cost setting on your own servers |
| jwt.io debugger (free web tool) | Page that decodes a JWT into header and payload | Seeing with your own eyes that the payload is readable; checking claims and `exp` | Never paste a real production token into any website: it is a live credential until it expires |
| OWASP Cheat Sheet Series (free docs) | Community security guides: Password Storage, Session Management, Authentication, JWT | Concrete, current settings (hash parameters, cookie flags, lockout advice) | Guidance, not code; recommended numbers change over time, so re-check before relying on old notes |

### Mastery Vocabulary Bridge (`BridgeCard`)

`masterySlug`: `mastery-24-api-gateway-rate-limiter`

| Plain-English intuition | Mastery term |
|---|---|
| "Five tries a minute, counted per account" | Fixed-window counter per key (user, IP or API key) |
| "Ten tries slipped through across the minute boundary" | Boundary burst (2× the limit in 2 s); sliding-window counter or token bucket / GCRA |
| "The desk says: too many, come back later" | `429 Too Many Requests` with `Retry-After` |
| "Every server must agree on the count" | Central counter store vs local decisions with async sync; overshoot as a stated SLO |
| "If the counter is broken, let people in or keep them out?" | Fail open vs fail closed (fail closed only for abuse limits such as logins and one-time codes) |
| "Check the ticket at the front door" | Authenticate at the gateway edge with cached signing keys, then limit per key |

What changes at massive scale (`changes`, exactly 3):

1. Hundreds of gateway servers in several regions each see only part of one client's traffic, so an exact count would mean a remote call on every request; large systems count locally, sync every fraction of a second, and accept a small, stated overshoot.
2. The attacker you are limiting becomes the limiter's busiest counter: even rejected requests cost a check, so rejecting must be cheap or the limiter itself falls over.
3. When the counter store fails you must choose per limit: fail open (keep serving, risk abuse) or fail closed (safe but an outage); login and one-time-code limits usually fail closed, ordinary API quotas fail open.

---

## Tab 4: Practice & Glossary

### Scenario MCQs (4; exactly one correct each; ids prefixed `f07-auth-and-security-`)

**`f07-auth-and-security-q1` (scenario).** Maya (user 42) is logged in with a valid session and requests `GET /grades/43`, another student's grades. A second request for `/grades/43` arrives with no cookie at all. Which pair of responses is right?
- A. `401` for both.
- B. `403` for Maya's request, `401` for the request with no cookie. **(correct)**
- C. `401` for Maya's request, `403` for the request with no cookie.
- D. `200` with an empty list for Maya, `401` for the request with no cookie.
- *Hint:* Ask two questions in order: "do we know who this is?", then "may they see this?"
- *Explanation:* B: Maya passed authentication (her session says user 42) but fails authorization for record 43, so `403`; the anonymous request failed authentication, so `401`, which despite its name means "log in first". A tells Maya to log in again, which can never help. C swaps the meanings. D hides a permission failure as "no data", which makes access bugs invisible; some APIs deliberately answer `404` to hide that a record exists, but never a fake `200`.

**`f07-auth-and-security-q2` (scenario).** A startup stored `SHA-256(password)` for its 10,000 users, with no salt. The table leaks. Which design would have protected users best?
- A. Encrypt each password with a key stored on the same server.
- B. Hash each password with its own random salt using bcrypt or Argon2, tuned to about 100 ms per hash. **(correct)**
- C. Apply SHA-256 twice.
- D. Keep SHA-256 but require passwords of at least 8 lowercase letters.
- *Hint:* The attacker now guesses on their own machines. What decides how fast each guess is, and whether one guess tests every account?
- *Explanation:* B cuts guessing from about 10⁹ to about 10³ per second (indicative), and per-user salts force the attacker to attack each account separately (10,000 × 10,000 common passwords ≈ 27.8 h instead of one pass). A makes passwords reversible: whoever steals the table can likely steal the key from the same server and read every password at once. C is still a fast hash: about twice the work, so roughly 5 × 10⁸ guesses/s. D leaves 26⁸ ≈ 2.1 × 10¹¹ combinations, which a fast hash exhausts in about 209 s.

**`f07-auth-and-security-q3` (scenario).** The campus app issues 24-hour JWT access tokens and no refresh tokens. A student's phone is stolen at 09:00; at 09:05 an admin deletes her account row in the database. What happens to the thief's token, and what is the best fix?
- A. It stops working at 09:05, because the user row no longer exists.
- B. It keeps working until its `exp`, up to 24 h, because servers check only the signature and expiry; fix it with 10-minute access tokens plus a refresh token the server can delete. **(correct)**
- C. It stops working at once, because a JWT is encrypted with the user's password.
- D. It keeps working; fix it by signing tokens with a longer, stronger key.
- *Hint:* What does a server actually look at when it accepts a JWT?
- *Explanation:* B: verifying a JWT needs no lookup, so nothing notices the deleted row; with 10-min tokens the thief has at most 10 minutes, and the deleted refresh token blocks renewal (truly immediate cut-off needs a per-request check such as a session). A would require reading the user row on every request, which the JWT was chosen to avoid. C is false twice: JWTs are signed, not encrypted, and never derived from the password. D: key strength is irrelevant, because the thief holds a genuinely valid token.

**`f07-auth-and-security-q4` (scenario).** Login is limited to 5 attempts per minute per account, with windows starting on each clock minute. The logs show 10 failed attempts on Maya's account between 10:00:59 and 10:01:01. What is going on?
- A. The counter has a bug: no 60-second span should ever contain more than 5 attempts.
- B. Expected behaviour: 5 attempts counted in the 10:00 window and 5 in the 10:01 window; a fixed window allows up to twice the limit across a boundary, while the daily maximum stays 5 × 1,440 = 7,200. **(correct)**
- C. The attacker must have used two IP addresses to get past the limit.
- D. The server's clock is wrong.
- *Hint:* When does the counter go back to zero?
- *Explanation:* B: the counter restarts at each minute, so an attacker who times attempts at the end of one window and the start of the next gets 10 in 2 s; that is the known fixed-window flaw, and a token bucket (F33) smooths it. A describes a sliding window, which this limiter is not. C is irrelevant: the key is the account, so IP addresses don't change its count. D: the timestamps line up exactly with a minute boundary, which is the signature of the window reset, not of a bad clock.

### Mini-design prompt (`defend`-style, id `f07-auth-and-security-design`)

**Prompt.** Design login and request checks for "CampusHub", a grades-and-timetable portal for 10,000 students with a website and a mobile app. Students sign in with their university account through the university's sign-in server (`sso.campus.example`, run by campus IT; you design its login limits too). On results day, 50% of students are online and each active student sends 1 request every 10 s. When a student is expelled or reports a stolen phone, access to grades must stop within 60 s. One session store handles about 50,000 lookups/s; bcrypt costs about 100 ms per hash on one CPU core (both indicative). Choose sessions or JWTs and their lifetimes, refresh tokens and login limits, and show the numbers.

**Walkthrough answer.**
1. *Load.* 10,000 × 50% = 5,000 active students; 5,000 / 10 s = **500 requests/s** at peak.
2. *Signing in (OAuth2 + OpenID Connect).* CampusHub sends the student to `sso.campus.example` asking only for `openid profile` (who you are, your name), nothing that can change data. The student types the password on the university page only; CampusHub gets a one-time code and swaps it server to server for an ID token saying "student 42". The mobile app can't hide a client secret, so it uses the same code flow with PKCE, a one-time random proof created per login.
3. *Option A: server sessions.* 500 lookups/s = 500 / 50,000 = **1%** of one store. Revocation: delete the student's session rows; the next request gets `401`, well inside 60 s.
4. *Option B: 15-min JWTs.* 0 lookups per request; refreshes 5,000 × 4 / 3,600 ≈ **5.6/s**. But a stolen phone's token works for up to **15 min**: fails the 60 s rule. *1-min JWTs:* 5,000 / 60 ≈ **83/s** refreshes and a 1-minute window that only just meets the rule, with every client refreshing every minute and the store still needed.
5. *Choice: server sessions for both clients.* Saving 500 lookups/s (1% of one store) isn't worth a revocation gap. Website: cookie with `Secure`, `HttpOnly`, `SameSite=Lax`, 30-minute idle timeout. Mobile: the session id kept in the phone's secure storage and sent in a header, valid up to 30 days but deletable at any moment. Index sessions by user id so "log out everywhere" deletes all of a student's rows at once.
6. *Expulsion.* Delete all sessions (`401` on the next request), change the role so grades return `403` even after a new login, and campus IT disables the university account so no new login succeeds.
7. *Login limits at `sso.campus.example`.* Passwords hashed with bcrypt or Argon2 and a per-user salt. 5 attempts per minute per account: at most 5 × 1,440 = **7,200 guesses/day**; the 10,000 most common passwords take **33.3 h**; the fixed-window edge allows 10 in 2 s, which is acceptable. Add 50 attempts per minute per IP: spraying one password across all 10,000 accounts from one IP takes 10,000 / 50 = **200 min** and stands out in the logs. After 20 failures in an hour, show a CAPTCHA instead of locking the account, so nobody can lock a classmate out on purpose.
8. *CPU check and watch list.* A busy morning of 3,000 logins in 10 minutes is 5 logins/s × 100 ms = **0.5 core** of hashing; an unlimited script at 100 guesses/s would burn **10 cores**, so the limit protects the server as well as the passwords. Everything runs over HTTPS only. Watch failed logins per account and per IP, session-store load, and `401` / `403` / `429` counts.

**Self-check rubric.**
- You computed peak requests per second and the store's load for sessions, and refreshes per second for JWTs.
- You computed each option's revocation window and compared it with the 60 s requirement using a number.
- You kept the password on the university's page (OAuth2 / OpenID Connect) and asked for the fewest scopes.
- You limited logins per account and per IP, did the guesses-per-day arithmetic, and named the window-edge burst.
- You stored passwords with a salted slow hash, required HTTPS and set the cookie flags.

### Glossary (10 terms; every `<Term>` used in the chapter appears here)

| Term | Plain-English definition |
|---|---|
| Authentication | Checking who someone is (a password, a session, a token); failing it returns `401`. |
| Authorization | Checking what an already-identified person may do (Maya may read only her own grades); failing it returns `403`. |
| Password hashing | Storing a one-way fingerprint of a password, made deliberately slow (bcrypt, Argon2), so a stolen table is expensive to guess against. |
| Salt | A random value stored per user and mixed in before hashing, so identical passwords get different hashes and each account must be attacked separately. |
| Session | The server's record that "this visitor is user 42", kept in a shared store under a long random id that the browser holds in a cookie. |
| JWT | JSON Web Token: a readable, signed `header.payload.signature` string that any server with the key can check without a lookup, valid until it expires. |
| Refresh token | A long-lived credential kept in the server's store and traded for new short-lived access tokens; deleting it stops future renewals. |
| OAuth 2.0 | A standard that lets you approve an app to act for you at another service ("Log in with…") without the app ever seeing your password. |
| Scope | A named permission attached to an OAuth token (`calendar.read`), limiting what the app can do with it. |
| Fixed-window rate limit | A counter per key that allows N attempts per clock window (5 per minute) and refuses the rest with `429`, resetting to zero each window. |

---

## Open questions

1. **Mastery bridge target.** `ROADMAP.md` lists F07 as bridging to "–", but every chapter ends with a `BridgeCard`, which needs a `masterySlug`. This spec uses `mastery-24-api-gateway-rate-limiter` (fixed-window counters, boundary bursts, `429`, fail open vs closed, authentication at the gateway edge). F33 bridges to the same chapter with more depth; confirm, or update the roadmap row (and `src/data/roadmap.ts`).
2. **Lifetime control is a `Segmented`, not a `Slider`.** Options are 1, 5, 15, 60 and 1,440 minutes so the "day-long token" anti-pattern is one click away; a linear slider over 1–1,440 is unusable. Zero is therefore unreachable, but `L = max(lifetimeMin, 1)` is kept as the division guard. `Requests per second` is also a `Segmented` (string values parsed to numbers) for the same reason.
3. **Indicative constants.** `SECS_PER_REQ = 10` (which fixes active users = 10 × rps), `STORE_CAP = 50,000/s`, `ATTACKER_GPS = 100/s`, session lookup ≈ 1 ms, bcrypt ≈ 100 ms per hash on the server, offline guessing at ≈ 10⁹/s (fast hash, one GPU) vs ≈ 10³/s (bcrypt), and the ~1-minute OAuth code lifetime are illustrative, not measured. Real bcrypt/Argon2 speeds depend on the cost settings chosen.
4. **Simplifications in the model.** Session revocation is shown as "≈ 0 (next request)", ignoring requests already in flight and any per-server session cache. JWT refresh load assumes every active user refreshes exactly once per lifetime and that each refresh costs one store lookup; the login itself is not counted. The worst-case JWT window assumes the token was stolen just after it was issued. Per-IP limits, CAPTCHAs and multi-factor login are taught in text only, not modelled.
5. **Edge burst.** `2A in 2 s` assumes an attacker who times attempts to the boundary; the true worst case within any 60 s span of a fixed window is `2A` in an arbitrarily short span. F33 owns the fix (token bucket, sliding windows); this chapter names it only.
6. **Depth deliberately left out.** Refresh-token rotation, PKCE internals (one plain-words mention in the mini-design), CSRF tokens beyond `SameSite`, where exactly a browser should keep a JWT, and signing algorithms (HS256 vs RS256/ES256, mentioned in one plain sentence) are out of scope for this foundation chapter.
7. **Source verification.** No external source was fetched. bcrypt's 72-byte limit, Argon2id being OWASP's first choice, the Cognito "fixed after creation" note, the cookie-flag behaviours and the tool descriptions are from memory and marked indicative / unverified.
