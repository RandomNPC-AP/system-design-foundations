import type { ReactNode } from 'react';
import { Term } from '@/components/ui/Term';
import type { BridgeCardProps } from '@/components/ui/BridgeCard';
import type { ConceptCardGroupProps } from '@/components/ui/ConceptCard';
import type { QuizCardProps } from '@/components/ui/QuizCard';
import type { TraceStep } from '@/components/ui/StepTrace';
import type { SimInput } from './sim';

const ID = 'f07-auth-and-security';

export const SUMMARY =
  'How a server learns who you are once, remembers it on every request, lets you take it back, and keeps guessers slow.';

/** One plain-English definition per term; shared by <Term> tooltips and the glossary. */
export const DEFS = {
  authn: 'Checking who someone is (a password, a session, a token); failing it returns 401.',
  authz: 'Checking what an already-identified person may do (Maya may read only her own grades); failing it returns 403.',
  hashing:
    'Storing a one-way fingerprint of a password, made deliberately slow (bcrypt, Argon2), so a stolen table is expensive to guess against.',
  salt: 'A random value stored per user and mixed in before hashing, so identical passwords get different hashes and each account must be attacked separately.',
  session:
    'The server’s record that "this visitor is user 42", kept in a shared store under a long random id that the browser holds in a cookie.',
  jwt: 'JSON Web Token: a readable, signed header.payload.signature string that any server with the key can check without a lookup, valid until it expires.',
  refresh:
    'A long-lived credential kept in the server’s store and traded for new short-lived access tokens; deleting it stops future renewals.',
  oauth:
    'A standard that lets you approve an app to act for you at another service ("Log in with…") without the app ever seeing your password.',
  scope: 'A named permission attached to an OAuth token (calendar.read), limiting what the app can do with it.',
  fixedWindow:
    'A counter per key that allows N attempts per clock window (5 per minute) and refuses the rest with 429, resetting to zero each window.',
} as const;

type DefKey = keyof typeof DEFS;

/** Inline jargon: dotted underline + tooltip. */
function T({ k, children }: { k: DefKey; children: ReactNode }) {
  return <Term def={DEFS[k]}>{children}</Term>;
}

const C = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs">{children}</code>;
const B = ({ children }: { children: ReactNode }) => <strong className="font-medium text-zinc-100">{children}</strong>;

export const PREREQS: ReactNode[] = [
  <>
    <B>F01: How a Request Travels.</B> HTTPS encrypts a request so nobody on caf&eacute; Wi-Fi can read it. Everything here assumes
    passwords, cookies and tokens only ever travel inside that encryption.
  </>,
  <>
    <B>F03: Scaling 101.</B> Stateless servers keep your session in a shared session store, found by a session id in your cookie. This
    chapter explains what that id is, how it is protected, and the alternative that needs no store.
  </>,
  <>
    <B>CS basics: hash functions.</B> A hash turns any input into a fixed-size fingerprint (<C>&quot;sunshine&quot;</C> &rarr;{' '}
    <C>a4c1&hellip;</C>), and you can&apos;t run it backwards to get the input.
  </>,
];

export const ANALOGY: ReactNode = (
  <>
    At a hotel, the front desk checks your ID once, then either writes you in its guest book and checks the book every time you ask for
    something (a <T k="session">session</T>), or gives you a tamper-proof signed wristband any staff member can check on sight without
    calling the desk (a <T k="jwt">JWT</T>), which can&apos;t be taken back until it expires. A valet key starts your car but
    won&apos;t open the trunk (an <T k="oauth">OAuth</T> <T k="scope">scope</T>), and the desk refuses more than 5 wrong room-number
    guesses a minute (a <T k="fixedWindow">rate limit</T>). The analogy breaks down on copying: a wristband is hard to copy, but a
    token is just text, so anyone who copies it <em>is</em> you until it stops working.
  </>
);

export const WHY: { label: string; body: ReactNode }[] = [
  {
    label: 'Problem',
    body: (
      <>
        HTTP forgets you between requests: each one arrives as a stranger. A server must learn who sent it, decide what that person may
        do, and keep out password guessers and token thieves, without making every request slow.
      </>
    ),
  },
  {
    label: 'Fix',
    body: (
      <>
        Check the password once against a slow, salted hash, then hand out a ticket: a random session id the servers look up in a shared
        store, or a signed token (JWT) any server can verify alone. &quot;Log in with Google&quot; (OAuth2) lets a trusted service do
        the password check so the app never sees it. Cap login attempts so guessing takes days, not seconds.
      </>
    ),
  },
  {
    label: 'When not to use it',
    body: (
      <>
        Don&apos;t build login and password storage yourself when a framework or managed identity service fits. Don&apos;t pick
        long-lived JWTs when access must be cut off at once: a session lookup costs about a millisecond.
      </>
    ),
  },
];

export const TRACE_TITLE =
  'Toy setup: Maya (user 42) logs into portal.campus.example. Passwords are hashed with bcrypt tuned to about 100 ms per hash (indicative). Session store lookup ≈ 1 ms (indicative).';

export const TRACE_STEPS: TraceStep[] = [
  {
    label: 'Send the password',
    detail: (
      <>
        <C>POST /login</C> with <C>maya@campus.example</C> and her password, over HTTPS (F01), so nobody on the Wi-Fi can read it.
      </>
    ),
  },
  {
    label: 'Check the hash',
    detail: (
      <>
        Server A reads her row: salt <C>x7Qp&hellip;</C> and a bcrypt hash. It hashes the typed password with that salt (about 100 ms, on
        purpose) and compares: match. The plain password is never stored.
      </>
    ),
  },
  {
    label: 'Hand out a ticket',
    detail: (
      <>
        A makes a random 128-bit session id, stores <C>sid &rarr; user 42, expires 10:30</C> in the session store, and replies{' '}
        <C>Set-Cookie: sid=&hellip;; HttpOnly; Secure; SameSite=Lax</C>.
      </>
    ),
  },
  {
    label: 'Ask for grades',
    detail: (
      <>
        <C>GET /grades/42</C> lands on server B. B looks up the cookie&apos;s id: 1 lookup, about 1 ms &rarr; user 42 (who). Grades 42
        are Maya&apos;s &rarr; <C>200 OK</C> (allowed). <C>GET /grades/43</C> &rarr; <C>403 Forbidden</C>; no cookie at all &rarr;{' '}
        <C>401</C>.
      </>
    ),
  },
  {
    label: 'Log out',
    detail: (
      <>
        The server deletes the session row. The next request with the old cookie finds nothing &rarr; <C>401</C>, at once. A JWT would
        keep working until its expiry, say up to 15 min.
      </>
    ),
  },
];

export const CARDS: ConceptCardGroupProps['cards'] = [
  {
    title: 'Authentication vs authorization',
    definition: (
      <>
        <T k="authn">Authentication</T> answers &quot;who are you?&quot; (password, session, token). <T k="authz">Authorization</T>{' '}
        answers &quot;what may you do?&quot; (Maya may read her own grades, not anyone else&apos;s). Failing the first is <C>401</C>;
        failing the second is <C>403</C>.
      </>
    ),
    example: (
      <>
        Three requests to <C>/grades/43</C>: no cookie &rarr; <C>401</C> (we don&apos;t know who you are). Maya&apos;s valid cookie
        &rarr; <C>403</C> (we know it&apos;s user 42; record 43 isn&apos;t hers). The registrar&apos;s cookie (role <C>staff</C>) &rarr;{' '}
        <C>200</C>. Same URL, three answers, two separate checks.
      </>
    ),
    gotcha: (
      <>
        <C>401</C>&apos;s official name is &quot;Unauthorized&quot;, but it means <em>unauthenticated</em>: &quot;log in first&quot;.
        Logging in again never fixes a <C>403</C>. And checking authorization on the screen only (hiding the button) is not a check: the
        server must refuse the request itself.
      </>
    ),
  },
  {
    title: 'Storing passwords: a deliberately slow hash',
    definition: (
      <>
        <T k="hashing">Password hashing</T> stores a one-way fingerprint of the password, never the password itself. At login you hash
        what was typed and compare. For passwords the hash must be <em>slow on purpose</em>: bcrypt or Argon2, with a cost setting you
        raise as hardware gets faster.
      </>
    ),
    example: (
      <>
        A database leaks and the attacker guesses offline. An 8-letter lowercase password has 26<sup>8</sup> = 208,827,064,576
        possibilities. With a fast hash (SHA-256 on a GPU, about 1,000,000,000 guesses/s, indicative): 208,827,064,576 / 10<sup>9</sup>{' '}
        &asymp; <B>209 s, 3.5 minutes</B>. With bcrypt at about 1,000 guesses/s (indicative): &asymp; 208,827,065 s &asymp;{' '}
        <B>6.6 years</B>. Same password, a million times slower to crack.
      </>
    ),
    gotcha: (
      <>
        Slow hashing doesn&apos;t save terrible passwords: the 10,000 most common passwords take 10,000 / 1,000 = 10 s per account even
        with bcrypt. Also block common passwords at sign-up. The slowness costs you too: 100 ms per login is 10 logins/s per CPU core,
        one more reason to limit login attempts (card 8).
      </>
    ),
  },
  {
    title: 'Salt: one random value per user',
    definition: (
      <>
        A <T k="salt">salt</T> is a random value generated for each user, stored next to the hash, and mixed into the password before
        hashing. It is not secret; its job is to make every user&apos;s hash different.
      </>
    ),
    example: (
      <>
        Users 7 and 42 both chose <C>sunshine</C>. Unsalted, both rows hold the same hash, so cracking one cracks both, and one pass of a
        10,000-word list checks <em>every</em> account at once (10,000 hashes total). With salts <C>k2Rw</C> and <C>x7Qp</C> the hashes
        differ, so the attacker must redo the list per user: 10,000 users &times; 10,000 words = 100,000,000 bcrypt guesses &divide;
        1,000/s &asymp; <B>27.8 hours</B> instead of 10 s.
      </>
    ),
    gotcha: (
      <>
        Never invent your own scheme (a fixed &quot;pepper&quot; string, double SHA-256, encryption). bcrypt and Argon2 generate and
        store the salt for you inside the hash string; use a vetted library.
      </>
    ),
  },
  {
    title: 'Server-side sessions and cookie flags',
    definition: (
      <>
        A <T k="session">session</T> is the server&apos;s record that &quot;this visitor is user 42&quot;, kept in a shared session store
        (F03) under a long random id. The browser holds only the id, in a cookie, and every request costs one store lookup.
      </>
    ),
    example: (
      <>
        3 servers, 600 requests/s in total: 600 lookups/s on the store, about 1 ms each (indicative). Logging out or a ban deletes one
        row: the very next request gets <C>401</C>. The id is 128 random bits, so guessing someone else&apos;s is hopeless (2
        <sup>128</sup> possibilities); <C>sid=41</C> &rarr; <C>sid=42</C> would be guessable in one try.
      </>
    ),
    gotcha: (
      <>
        Whoever holds the id is you, so set three cookie flags: <C>Secure</C> (only sent over HTTPS, never in readable form on caf&eacute;
        Wi-Fi), <C>HttpOnly</C> (page JavaScript can&apos;t read it, so injected script can&apos;t steal it) and <C>SameSite=Lax</C>{' '}
        (not sent on most requests started by other sites). Make a new id at login, and expire idle sessions (say 30 min).
      </>
    ),
  },
  {
    title: 'JWT: a signed, readable token',
    definition: (
      <>
        A <T k="jwt">JWT</T> (JSON Web Token) is three Base64url-encoded parts joined by dots: <C>header.payload.signature</C>. The
        payload carries claims such as <C>{'{"sub":"42","role":"student","exp":"10:15"}'}</C> (<C>exp</C> is really a Unix timestamp).
        The signature is a keyed fingerprint of the first two parts: any server holding the key can check it in microseconds, with no
        store lookup.
      </>
    ),
    example: (
      <>
        3 servers, 600 requests/s: <B>0</B> store lookups to check tokens, versus 600/s with sessions. Maya edits her payload to{' '}
        <C>{'"role":"admin"'}</C>: the signature no longer matches, so the server answers <C>401</C>.
      </>
    ),
    gotcha: (
      <>
        Signed is not encrypted. Anyone with the token can decode and read the payload, so never put secrets in it. And it is a
        &quot;bearer&quot; token: whoever holds it is Maya, so it must only travel over HTTPS. If every server holds the signing key, a
        leak from any one lets an attacker mint tokens; many systems sign with a private key and verify with a public one.
      </>
    ),
  },
  {
    title: 'Expiry, revocation and refresh tokens',
    definition: (
      <>
        Servers check a JWT&apos;s signature and <C>exp</C>, nothing else, so you can&apos;t &quot;take it back&quot; early: a stolen
        token works until it expires. The usual fix: a short-lived access token (5&ndash;15 min) plus a long-lived{' '}
        <T k="refresh">refresh token</T> kept in the store, which the app trades for a new access token when the old one expires and
        which you <em>can</em> delete.
      </>
    ),
    example: (
      <>
        10:00 Maya gets a 15-min access token (expires 10:15) and a 30-day refresh token. 10:02 her phone is stolen; 10:03 the admin
        deletes the refresh token. The thief&apos;s access token still works until 10:15: <B>12 more minutes</B>, then renewal fails.
        Cost: 60 / 15 = 4 refreshes per user per hour; 10,000 active users &times; 4 / 3,600 &asymp; <B>11.1 lookups/s</B>, versus
        1,000/s with sessions if each user sends a request every 10 s.
      </>
    ),
    gotcha: (
      <>
        Shorter tokens shrink the window but add refreshes (1-min tokens: 60 per user per hour). A &quot;deny list&quot; of revoked
        tokens checked on every request does make revocation immediate, but that is a store lookup per request again: a session with
        extra steps.
      </>
    ),
  },
  {
    title: 'OAuth2: "Log in with…" without sharing the password',
    definition: (
      <>
        <T k="oauth">OAuth 2.0</T> lets you approve an app to act for you at another service without giving the app your password. In the
        authorization-code flow the app sends you to the other service, you log in <em>there</em>, and the app gets back a one-time code
        it swaps (server to server) for an access token limited by a <T k="scope">scope</T>: a named permission such as{' '}
        <C>calendar.read</C>. OpenID Connect is a thin layer on top that also returns an ID token (a JWT saying who logged in); it is
        what &quot;Log in with Google&quot; actually uses.
      </>
    ),
    example: (
      <>
        StudyBuddy wants to read Maya&apos;s campus calendar. (1) It redirects her to <C>sso.campus.example</C> asking for{' '}
        <C>calendar.read</C>. (2) She types her password on the university&apos;s page only and approves. (3) She is sent back with a
        code valid for about a minute (indicative). (4) StudyBuddy&apos;s server swaps the code for a 1-hour token. (5) Reading the
        calendar &rarr; <C>200</C>; trying to delete an event &rarr; <C>403</C>: that scope was never granted.
      </>
    ),
    gotcha: (
      <>
        Ask for the fewest scopes that work: a token with <C>calendar.write</C> that leaks can delete classes. OAuth&apos;s access token
        says what the app may do, not who the user is; use the ID token (OpenID Connect) for login.
      </>
    ),
  },
  {
    title: 'A basic login limit: the fixed window',
    definition: (
      <>
        A <T k="fixedWindow">fixed-window rate limit</T> counts attempts per key (an account, or an IP address) in fixed clock windows,
        such as each calendar minute, and refuses the rest with <C>429 Too Many Requests</C>. The counter is a hash map entry like{' '}
        <C>login:maya:10:00 &rarr; 3</C> that starts at 0 each minute.
      </>
    ),
    example: (
      <>
        Limit 5 per minute per account. At most 5 &times; 1,440 minutes = <B>7,200 guesses per day</B>, so the 10,000 most common
        passwords take 10,000 / 5 = 2,000 min &asymp; <B>33.3 hours</B>, versus 100 s for a script trying 100 per second (indicative).
        Edge flaw: 5 attempts at 10:00:59 and 5 more at 10:01:00 are all allowed: <B>10 attempts in 2 s</B>, twice the limit.
      </>
    ),
    gotcha: (
      <>
        Per-account limits miss &quot;password spraying&quot;: one common password tried once on each of 10,000 accounts. Also limit
        per IP. Avoid hard lockouts (&quot;locked after 5 failures&quot;): an attacker can then lock any student out on purpose.
        Smoothing the edge burst is the job of a token bucket (F33).
      </>
    ),
  },
];

export const MYTHS: { myth: string; truth: string }[] = [
  {
    myth: 'A JWT is encrypted, so its payload is private.',
    truth:
      'It is only encoded: paste one into a decoder and you read "role":"student" in plain text. The signature stops changes, not reading, so never put secrets in the payload.',
  },
  {
    myth: 'Logging out kills my JWT.',
    truth:
      'Logging out deletes the copy on your device. A copy stolen earlier keeps working until its exp, because servers never ask anyone; that’s why access tokens last minutes, not days.',
  },
  {
    myth: 'SHA-256 is a secure hash, so it’s fine for passwords.',
    truth:
      'It is built to be fast: about a billion guesses a second on one GPU (indicative) cracks any 8-lowercase-letter password in about 3.5 minutes. Passwords need a deliberately slow, salted hash such as bcrypt or Argon2.',
  },
  {
    myth: '"Log in with Google" hands the app my Google password.',
    truth:
      'You type the password only on Google’s page. The app gets a token limited to the scopes you approve, which you can revoke from your Google account without changing the password.',
  },
];

// ---- Play ----

export const PLAY_DEFAULTS: SimInput = { mechanism: 'session', rps: 1000, lifetimeMin: 15, attempts: 5 };

export const PRESETS: { name: string; input: SimInput }[] = [
  { name: 'Campus portal on sessions', input: { mechanism: 'session', rps: 1000, lifetimeMin: 15, attempts: 5 } },
  { name: 'Big app, 15-minute JWTs', input: { mechanism: 'jwt', rps: 100000, lifetimeMin: 15, attempts: 5 } },
  { name: 'Day-long tokens, no login limit', input: { mechanism: 'jwt', rps: 1000, lifetimeMin: 1440, attempts: 0 } },
];

export const MISSIONS: string[] = [
  'Load Campus portal on sessions and set Requests per second to 100,000: store lookups jump 1,000 → 100,000/s and load 2.0% → 200% (saturated); now switch Mechanism to JWT and load falls to 2.2% (1,111/s), but the revocation window grows from ≈ 0 to up to 15 min.',
  'Load Big app, 15-minute JWTs and set Access-token lifetime to 1 min: the revocation window shrinks 15 → 1 min, but refreshes rise 1,111 → 16,667/s (load 2.2% → 33%), each user refreshes 4 → 60 times an hour, and the saving over sessions drops 90× → 6×.',
  'Load Day-long tokens, no login limit and set Login attempts per minute to 5: guesses per day fall 8,640,000 → 7,200 and the common-password list goes from 100 s to 33.3 h, while the edge burst appears as 10 attempts in 2 s.',
];

// ---- Compare & Bridge ----

export const RULE_OF_THUMB: string[] = [
  'For a web app on your own domain, default to server sessions in a Secure, HttpOnly, SameSite cookie; reach for JWTs when many services or other organisations must check identity without sharing one store.',
  'If you use JWTs, keep access tokens to 5–15 minutes with a revocable refresh token, and never put secrets in the payload.',
  'Store passwords only with a salted bcrypt or Argon2 hash from a vetted library (or let an identity provider do it), send every credential over HTTPS, and limit login attempts per account and per IP.',
];

export const TOOLS_NOTE = 'Indicative; from memory, not verified against sources.';

export const TOOLS: { tool: string; kind: string; good: string; watch: string }[] = [
  {
    tool: 'Auth0 / Okta (commercial)',
    kind: 'Managed identity service: sign-up, login, "Log in with…", multi-factor',
    good: 'OAuth2 / OpenID Connect, social logins and MFA without writing login code',
    watch: 'Price grows with active users; if it is down, nobody can log in; hard to leave later',
  },
  {
    tool: 'Amazon Cognito (aws)',
    kind: 'AWS’s managed user directory and sign-in service',
    good: 'Cheap sign-in at scale inside AWS; issues JWTs that other AWS services accept',
    watch: 'Some settings are fixed once a user pool is created (unverified); hosted login pages are hard to customise',
  },
  {
    tool: 'Keycloak (oss)',
    kind: 'Self-hosted identity server (OAuth2, OpenID Connect, SAML)',
    good: 'Full control, single sign-on across many internal apps, no per-user fee',
    watch: 'You run, patch, back up and scale it yourself; it becomes the front door for every app',
  },
  {
    tool: 'bcrypt / Argon2 libraries (oss)',
    kind: 'Password-hashing functions in every major language',
    good: 'Salted, tunable slow hashes in one function call; Argon2id is OWASP’s first choice',
    watch: 'bcrypt only uses the first 72 bytes of a password; measure the cost setting on your own servers',
  },
  {
    tool: 'jwt.io debugger (free web tool)',
    kind: 'Page that decodes a JWT into header and payload',
    good: 'Seeing with your own eyes that the payload is readable; checking claims and exp',
    watch: 'Never paste a real production token into any website: it is a live credential until it expires',
  },
  {
    tool: 'OWASP Cheat Sheet Series (free docs)',
    kind: 'Community security guides: Password Storage, Session Management, Authentication, JWT',
    good: 'Concrete, current settings (hash parameters, cookie flags, lockout advice)',
    watch: 'Guidance, not code; recommended numbers change over time, so re-check before relying on old notes',
  },
];

export const BRIDGE: BridgeCardProps = {
  masterySlug: 'mastery-24-api-gateway-rate-limiter',
  translations: [
    { intuition: '"Five tries a minute, counted per account"', mastery: 'Fixed-window counter per key (user, IP or API key)' },
    {
      intuition: '"Ten tries slipped through across the minute boundary"',
      mastery: 'Boundary burst (2× the limit in 2 s); sliding-window counter or token bucket / GCRA',
    },
    { intuition: '"The desk says: too many, come back later"', mastery: '429 Too Many Requests with Retry-After' },
    {
      intuition: '"Every server must agree on the count"',
      mastery: 'Central counter store vs local decisions with async sync; overshoot as a stated SLO',
    },
    {
      intuition: '"If the counter is broken, let people in or keep them out?"',
      mastery: 'Fail open vs fail closed (fail closed only for abuse limits such as logins and one-time codes)',
    },
    {
      intuition: '"Check the ticket at the front door"',
      mastery: 'Authenticate at the gateway edge with cached signing keys, then limit per key',
    },
  ],
  changes: [
    'Hundreds of gateway servers in several regions each see only part of one client’s traffic, so an exact count would mean a remote call on every request; large systems count locally, sync every fraction of a second, and accept a small, stated overshoot.',
    'The attacker you are limiting becomes the limiter’s busiest counter: even rejected requests cost a check, so rejecting must be cheap or the limiter itself falls over.',
    'When the counter store fails you must choose per limit: fail open (keep serving, risk abuse) or fail closed (safe but an outage); login and one-time-code limits usually fail closed, ordinary API quotas fail open.',
  ],
};

// ---- Practice & Glossary ----

export const QUIZZES: QuizCardProps[] = [
  {
    id: `${ID}-q1`,
    kind: 'scenario',
    question: (
      <>
        Maya (user 42) is logged in with a valid session and requests <C>GET /grades/43</C>, another student&apos;s grades. A second
        request for <C>/grades/43</C> arrives with no cookie at all. Which pair of responses is right?
      </>
    ),
    options: [
      { id: 'a', text: <><C>401</C> for both.</> },
      { id: 'b', text: <><C>403</C> for Maya&apos;s request, <C>401</C> for the request with no cookie.</>, correct: true },
      { id: 'c', text: <><C>401</C> for Maya&apos;s request, <C>403</C> for the request with no cookie.</> },
      { id: 'd', text: <><C>200</C> with an empty list for Maya, <C>401</C> for the request with no cookie.</> },
    ],
    hint: 'Ask two questions in order: "do we know who this is?", then "may they see this?"',
    explanation: (
      <>
        B: Maya passed authentication (her session says user 42) but fails authorization for record 43, so <C>403</C>; the anonymous
        request failed authentication, so <C>401</C>, which despite its name means &quot;log in first&quot;. A tells Maya to log in
        again, which can never help. C swaps the meanings. D hides a permission failure as &quot;no data&quot;, which makes access bugs
        invisible; some APIs deliberately answer <C>404</C> to hide that a record exists, but never a fake <C>200</C>.
      </>
    ),
  },
  {
    id: `${ID}-q2`,
    kind: 'scenario',
    question: (
      <>
        A startup stored <C>SHA-256(password)</C> for its 10,000 users, with no salt. The table leaks. Which design would have protected
        users best?
      </>
    ),
    options: [
      { id: 'a', text: 'Encrypt each password with a key stored on the same server.' },
      { id: 'b', text: 'Hash each password with its own random salt using bcrypt or Argon2, tuned to about 100 ms per hash.', correct: true },
      { id: 'c', text: 'Apply SHA-256 twice.' },
      { id: 'd', text: 'Keep SHA-256 but require passwords of at least 8 lowercase letters.' },
    ],
    hint: 'The attacker now guesses on their own machines. What decides how fast each guess is, and whether one guess tests every account?',
    explanation: (
      <>
        B cuts guessing from about 10<sup>9</sup> to about 10<sup>3</sup> per second (indicative), and per-user salts force the attacker
        to attack each account separately (10,000 &times; 10,000 common passwords &asymp; 27.8 h instead of one pass). A makes passwords
        reversible: whoever steals the table can likely steal the key from the same server and read every password at once. C is still a
        fast hash: about twice the work, so roughly 5 &times; 10<sup>8</sup> guesses/s. D leaves 26<sup>8</sup> &asymp; 2.1 &times; 10
        <sup>11</sup> combinations, which a fast hash exhausts in about 209 s.
      </>
    ),
  },
  {
    id: `${ID}-q3`,
    kind: 'scenario',
    question:
      'The campus app issues 24-hour JWT access tokens and no refresh tokens. A student’s phone is stolen at 09:00; at 09:05 an admin deletes her account row in the database. What happens to the thief’s token, and what is the best fix?',
    options: [
      { id: 'a', text: 'It stops working at 09:05, because the user row no longer exists.' },
      {
        id: 'b',
        text: 'It keeps working until its exp, up to 24 h, because servers check only the signature and expiry; fix it with 10-minute access tokens plus a refresh token the server can delete.',
        correct: true,
      },
      { id: 'c', text: 'It stops working at once, because a JWT is encrypted with the user’s password.' },
      { id: 'd', text: 'It keeps working; fix it by signing tokens with a longer, stronger key.' },
    ],
    hint: 'What does a server actually look at when it accepts a JWT?',
    explanation:
      'B: verifying a JWT needs no lookup, so nothing notices the deleted row; with 10-min tokens the thief has at most 10 minutes, and the deleted refresh token blocks renewal (truly immediate cut-off needs a per-request check such as a session). A would require reading the user row on every request, which the JWT was chosen to avoid. C is false twice: JWTs are signed, not encrypted, and never derived from the password. D: key strength is irrelevant, because the thief holds a genuinely valid token.',
  },
  {
    id: `${ID}-q4`,
    kind: 'scenario',
    question:
      'Login is limited to 5 attempts per minute per account, with windows starting on each clock minute. The logs show 10 failed attempts on Maya’s account between 10:00:59 and 10:01:01. What is going on?',
    options: [
      { id: 'a', text: 'The counter has a bug: no 60-second span should ever contain more than 5 attempts.' },
      {
        id: 'b',
        text: 'Expected behaviour: 5 attempts counted in the 10:00 window and 5 in the 10:01 window; a fixed window allows up to twice the limit across a boundary, while the daily maximum stays 5 × 1,440 = 7,200.',
        correct: true,
      },
      { id: 'c', text: 'The attacker must have used two IP addresses to get past the limit.' },
      { id: 'd', text: 'The server’s clock is wrong.' },
    ],
    hint: 'When does the counter go back to zero?',
    explanation:
      'B: the counter restarts at each minute, so an attacker who times attempts at the end of one window and the start of the next gets 10 in 2 s; that is the known fixed-window flaw, and a token bucket (F33) smooths it. A describes a sliding window, which this limiter is not. C is irrelevant: the key is the account, so IP addresses don’t change its count. D: the timestamps line up exactly with a minute boundary, which is the signature of the window reset, not of a bad clock.',
  },
];

export const DESIGN = {
  id: `${ID}-design`,
  prompt: (
    <>
      Design login and request checks for <strong className="font-medium text-zinc-100">&quot;CampusHub&quot;</strong>, a
      grades-and-timetable portal for 10,000 students with a website and a mobile app. Students sign in with their university account
      through the university&apos;s sign-in server (<C>sso.campus.example</C>, run by campus IT; you design its login limits too). On
      results day, 50% of students are online and each active student sends 1 request every 10 s. When a student is expelled or reports
      a stolen phone, access to grades must stop within 60 s. One session store handles about 50,000 lookups/s; bcrypt costs about 100
      ms per hash on one CPU core (both indicative). Choose sessions or JWTs and their lifetimes, refresh tokens and login limits, and
      show the numbers.
    </>
  ),
  requirements: [
    '10,000 students, website and mobile app, signing in through sso.campus.example',
    'Results day: 50% online, 1 request every 10 s per active student',
    'Access to grades must stop within 60 s of an expulsion or a stolen-phone report',
    'One session store: about 50,000 lookups/s; bcrypt: about 100 ms per hash per CPU core (indicative)',
    'Choose sessions or JWTs, their lifetimes, refresh tokens and login limits, and show the numbers',
  ],
  walkthrough: [
    'Load. 10,000 × 50% = 5,000 active students; 5,000 / 10 s = 500 requests/s at peak.',
    'Signing in (OAuth2 + OpenID Connect). CampusHub sends the student to sso.campus.example asking only for "openid profile" (who you are, your name), nothing that can change data. The student types the password on the university page only; CampusHub gets a one-time code and swaps it server to server for an ID token saying "student 42". The mobile app can’t hide a client secret, so it uses the same code flow with PKCE, a one-time random proof created per login.',
    'Option A: server sessions. 500 lookups/s = 500 / 50,000 = 1% of one store. Revocation: delete the student’s session rows; the next request gets 401, well inside 60 s.',
    'Option B: 15-min JWTs. 0 lookups per request; refreshes 5,000 × 4 / 3,600 ≈ 5.6/s. But a stolen phone’s token works for up to 15 min: fails the 60 s rule. 1-min JWTs: 5,000 / 60 ≈ 83/s refreshes and a 1-minute window that only just meets the rule, with every client refreshing every minute and the store still needed.',
    'Choice: server sessions for both clients. Saving 500 lookups/s (1% of one store) isn’t worth a revocation gap. Website: cookie with Secure, HttpOnly, SameSite=Lax, 30-minute idle timeout. Mobile: the session id kept in the phone’s secure storage and sent in a header, valid up to 30 days but deletable at any moment. Index sessions by user id so "log out everywhere" deletes all of a student’s rows at once.',
    'Expulsion. Delete all sessions (401 on the next request), change the role so grades return 403 even after a new login, and campus IT disables the university account so no new login succeeds.',
    'Login limits at sso.campus.example. Passwords hashed with bcrypt or Argon2 and a per-user salt. 5 attempts per minute per account: at most 5 × 1,440 = 7,200 guesses/day; the 10,000 most common passwords take 33.3 h; the fixed-window edge allows 10 in 2 s, which is acceptable. Add 50 attempts per minute per IP: spraying one password across all 10,000 accounts from one IP takes 10,000 / 50 = 200 min and stands out in the logs. After 20 failures in an hour, show a CAPTCHA instead of locking the account, so nobody can lock a classmate out on purpose.',
    'CPU check and watch list. A busy morning of 3,000 logins in 10 minutes is 5 logins/s × 100 ms = 0.5 core of hashing; an unlimited script at 100 guesses/s would burn 10 cores, so the limit protects the server as well as the passwords. Everything runs over HTTPS only. Watch failed logins per account and per IP, session-store load, and 401 / 403 / 429 counts.',
  ] as string[],
  rubric: [
    'You computed peak requests per second and the store’s load for sessions, and refreshes per second for JWTs.',
    'You computed each option’s revocation window and compared it with the 60 s requirement using a number.',
    'You kept the password on the university’s page (OAuth2 / OpenID Connect) and asked for the fewest scopes.',
    'You limited logins per account and per IP, did the guesses-per-day arithmetic, and named the window-edge burst.',
    'You stored passwords with a salted slow hash, required HTTPS and set the cookie flags.',
  ],
};

export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Authentication', def: DEFS.authn },
  { term: 'Authorization', def: DEFS.authz },
  { term: 'Password hashing', def: DEFS.hashing },
  { term: 'Salt', def: DEFS.salt },
  { term: 'Session', def: DEFS.session },
  { term: 'JWT', def: DEFS.jwt },
  { term: 'Refresh token', def: DEFS.refresh },
  { term: 'OAuth 2.0', def: DEFS.oauth },
  { term: 'Scope', def: DEFS.scope },
  { term: 'Fixed-window rate limit', def: DEFS.fixedWindow },
];
