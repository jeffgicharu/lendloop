# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a tool-lending board for a neighbourhood. Neighbours list the tools they're happy to lend, ask to borrow each other's tools for a date range, and get emails when a request is made or answered. If a loan runs late, the borrower gets a daily reminder until it's back.

It's a Next.js app on Clerk and Convex, with the notifications and reminders run by n8n.

- **Public page:** the name, the tagline and a live list of tools available right now. The list shows a tool's name and category and nothing about its owner. There's also a "Sign in to lend or borrow" button.
- **Signed in:** all tools with their availability, filterable by category, plus *My listings*, *My requests* and *Incoming requests*. List a tool, ask for dates, approve or decline, and mark a loan returned.
- **Admins:** remove any listing, see every loan, and award or withdraw the **Trusted Lender** badge.
- **Automation (n8n):** an email to the right person when a request is created or changes status, a daily overdue-reminder run, and an error workflow that alerts ops when either fails. Each loan shows what the automations did for it, for example *"Overdue reminder sent · 2 days ago"*.

## Contents

- [Running it locally](#running-it-locally)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Roles and access rules](#roles-and-access-rules)
- [Security and data minimisation](#security-and-data-minimisation)
- [Reliability: retries, idempotency and failures](#reliability-retries-idempotency-and-failures)
- [Tests](#tests)
- [Seeing the automation and its failure paths](#seeing-the-automation-and-its-failure-paths)
- [Project layout](#project-layout)
- [What I'd change for production](#what-id-change-for-production)

## Running it locally

You need Node.js 20.9 or later, Docker with Compose, and a free [Clerk](https://clerk.com) account. Convex can run on your machine without an account.

```bash
git clone https://github.com/jeffgicharu/lendloop.git
cd lendloop
npm install
cp .env.example .env.local
```

**1. Clerk.** Create an application in the [Clerk dashboard](https://dashboard.clerk.com) (the email sign-in method is enough). Copy its publishable key and secret key from *API keys* into `.env.local`.

**2. Convex.** In a terminal you leave open, run:

```bash
npx convex dev
```

When it asks, choose **Start without an account (run Convex locally)**. It starts a local backend, writes `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL` and `NEXT_PUBLIC_CONVEX_SITE_URL` into `.env.local`, and keeps pushing your functions as you edit. The first push stops with *"CLERK_JWT_ISSUER_DOMAIN … was not set"*; the next step sets it, and the watcher picks it up. (Logging in and using a cloud dev deployment also works; see [the note on cloud deployments](#using-a-cloud-convex-deployment).)

**3. Wire everything together.** In a second terminal:

```bash
npm run setup
```

[`scripts/setup.mjs`](scripts/setup.mjs) is safe to run again. It:

- creates a Clerk JWT template named `convex`, through Clerk's API with your secret key, carrying only `name`, `given_name`, `email` and `email_verified`;
- generates the two HMAC signing keys and writes them to `n8n/.env` (git-ignored, mode 600);
- sets the Convex deployment's environment: `CLERK_JWT_ISSUER_DOMAIN` (derived from your publishable key), `N8N_WEBHOOK_URL`, both signing keys, `APP_URL` and `APP_TIMEZONE`.

Secret values are never printed. They reach the Convex CLI on stdin, so they stay out of shell history and the process list.

**4. Start n8n and the mail catcher.**

```bash
docker compose up -d
```

The first start takes about a minute: a one-off `n8n-init` container prepares n8n's database, imports the signing keys as encrypted n8n credentials, and imports and publishes the three workflows from [`n8n/workflows`](n8n/workflows).

- n8n: <http://localhost:5678>. Create the owner account on your first visit; it only exists on your machine.
- Mailpit: <http://localhost:8025>. Every email n8n sends lands here; nothing leaves your machine.

**5. Run the app.**

```bash
npm run dev
```

Open <http://localhost:3000> and sign up.

**Optional.** Load some demo neighbours, tools and loans (one of them already overdue), and make yourself an admin after signing in once:

```bash
npx convex run seed:demo
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

Both are internal functions. They run with the deployment's admin key, which the CLI holds and the browser never does.

### Using a cloud Convex deployment

A cloud deployment can't reach n8n on `localhost`, so expose n8n through a tunnel (for example `cloudflared tunnel --url http://localhost:5678`). Put the public webhook URL in `.env.local` as `N8N_PUBLIC_WEBHOOK_URL=https://<tunnel>/webhook/lendloop/request-events` before running `npm run setup`. Then tell n8n where Convex is: put `CONVEX_SITE_URL=https://<deployment>.convex.site` in a `.env` file next to `docker-compose.yml`. Everything else is the same.

## Environment variables

There are no real values in the repository. Examples: [`.env.example`](.env.example) and [`n8n/.env.example`](n8n/.env.example).

**`.env.local`** (Next.js and the Convex CLI)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key (browser) |
| `CLERK_SECRET_KEY` | Clerk secret key (server, and `npm run setup`) |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `…_SIGN_UP_URL` | `/sign-in`, `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `…_SIGN_UP_…` | Where to go after signing in: `/tools` |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | Written by `npx convex dev` |
| `N8N_PUBLIC_WEBHOOK_URL` | Only for a cloud Convex deployment (see above) |

**Convex deployment environment** (set by `npm run setup`; list with `npx convex env list`)

| Variable | Purpose |
| --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk issuer that Convex verifies tokens against |
| `N8N_WEBHOOK_URL` | The request-notification webhook in n8n |
| `N8N_WEBHOOK_SECRET` | Signs Convex → n8n webhooks |
| `AUTOMATION_API_SECRET` | Verifies n8n → Convex calls |
| `APP_URL` | Base URL for links in emails |
| `APP_TIMEZONE` | Decides what "today" and "overdue" mean (default `Africa/Nairobi`) |

**`n8n/.env`** (read only by the one-shot `n8n-init` container)

| Variable | Purpose |
| --- | --- |
| `N8N_WEBHOOK_SECRET`, `AUTOMATION_API_SECRET` | The same two keys, stored as encrypted n8n credentials |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Outgoing mail. Defaults point at Mailpit |

**Compose overrides** (optional, in a `.env` beside `docker-compose.yml`; none of them is secret): `CONVEX_SITE_URL` (default `http://host.docker.internal:3211`), `NOTIFY_FROM_EMAIL`, `OPS_EMAIL`, `GENERIC_TIMEZONE`.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js App Router<br/>(React client components)"]
  end
  Clerk["Clerk<br/>sign-in, JWT template 'convex'"]
  subgraph Convex
    Fn["Queries and mutations<br/>(identity and role checks)"]
    DB[("users · tools · loans<br/>outbox · loanActivity")]
    Act["deliver action<br/>(outbox + retries)"]
    HTTP["HTTP actions<br/>/automation/*"]
  end
  subgraph n8n
    W1["Request notifications<br/>(webhook)"]
    W2["Overdue reminders<br/>(daily 08:00)"]
    W3["Automation errors<br/>(error workflow)"]
  end
  Mail["SMTP<br/>(Mailpit locally)"]

  UI -- sign in --> Clerk
  Clerk -- short-lived JWT --> UI
  UI -- "useQuery / useMutation + JWT" --> Fn
  Fn --- DB
  Fn -- "schedules" --> Act
  Act -- "POST, HMAC-signed" --> W1
  W2 -- "GET overdue-loans, HMAC-signed" --> HTTP
  W1 -- "POST activity, HMAC-signed" --> HTTP
  W2 -- "POST activity, HMAC-signed" --> HTTP
  HTTP --- DB
  W1 --> Mail
  W2 --> Mail
  W1 -. failure .-> W3
  W2 -. failure .-> W3
  W3 --> Mail
```

**Next.js** renders the UI. Every signed-in page is a static shell that fills in from Convex's reactive queries, so lists update live as neighbours list tools or answer requests. The App Router layout doesn't make access decisions; it only redirects signed-out visitors to sign in.

**Clerk** handles sign-in. Its `convex` JWT template issues a short-lived token that the Convex client sends with every call. Convex verifies it against `CLERK_JWT_ISSUER_DOMAIN` ([`convex/auth.config.ts`](convex/auth.config.ts)).

**Convex** holds the data and every business rule. Each public function is built from one of four wrappers in [`convex/functions.ts`](convex/functions.ts): `userQuery`, `userMutation`, `adminQuery`, `adminMutation`. The wrapper resolves the caller from the verified token and hands the handler `ctx.viewer`; the handler then checks ownership of the specific tool or loan. Loan dates are calendar days in the neighbourhood's time zone, so a loan doesn't turn overdue at 03:00 because a server runs on UTC.

**n8n** sends the email and runs the schedule. Convex never sends mail itself, and n8n never reads the database: it only sees what the signed HTTP endpoints give it.

### The two workflows

**Request notification** ([`n8n/workflows/request-notifications.json`](n8n/workflows/request-notifications.json))

1. A mutation changes a loan, for example `loans.request` or `loans.approve`. In the same transaction it writes an outbox row with an event id such as `loan:<id>:request.approved`, and schedules `notifications.deliver`.
2. The action builds the payload, signs it and POSTs it to the n8n webhook. On a timeout, a 5xx or a 404 (n8n restarting) it retries after 10 s, 1 min, 5 min, 15 min and 1 h, then marks the row failed. A 401 isn't retried.
3. n8n checks the signature against the raw body and answers **202** at once, or **401** if the signature is bad.
4. *Skip duplicate deliveries* drops any event id it has already seen. The email goes out (3 tries), and the outcome (`sent` or `failed`) is POSTed back to `/automation/activity`, keyed by the event id.

**Overdue reminders** ([`n8n/workflows/overdue-reminders.json`](n8n/workflows/overdue-reminders.json))

1. Every day at 08:00 (Africa/Nairobi), n8n sends a signed `GET /automation/overdue-loans`.
2. Convex returns loans that are approved, past their end date and not yet reminded today. Each comes with an idempotency key `overdue:<loanId>:<date>`.
3. n8n emails each borrower and reports each outcome back. If any email failed, the run ends with an error, so ops hears about it.

**Automation errors** ([`n8n/workflows/automation-errors.json`](n8n/workflows/automation-errors.json)) is the error workflow of both. It emails `OPS_EMAIL` the workflow name, failed node, error and a link to the execution.

### Data model

| Table | What it holds |
| --- | --- |
| `users` | Clerk token identifier, first name, verified email, `role` (`user`/`admin`), `trustedLender` |
| `tools` | Owner, name, category, condition, description. Soft-deleted with `removedAt` so loan history keeps its names |
| `loans` | Tool, lender, borrower, `startDate`/`endDate` (inclusive), status `pending → approved → returned`, or `declined`/`cancelled` |
| `outbox` | One row per notification event: delivery status, attempts, last error |
| `loanActivity` | What n8n reported: kind (`notification`/`overdue_reminder`), `sent`/`failed`, recipient, attempts. Unique per idempotency key |

## Roles and access rules

All of these are enforced in Convex functions. The UI hides buttons people can't use, but that's for comfort only: calling a function directly with someone else's ids gets a `FORBIDDEN` error.

| Action | Who | Where |
| --- | --- | --- |
| See the public list (name and category) | Anyone | `tools.listPublic` |
| See the full board, list a tool | Signed-in users | `tools.list`, `tools.create` |
| Edit a listing | Its owner only. Admins moderate by removing, not editing | `tools.update` |
| Remove a listing | Its owner (not while it's out on loan), or any admin | `tools.remove` |
| Ask to borrow | Signed-in users, not for their own tools | `loans.request` |
| Approve, decline, mark returned | The tool's owner only | `loans.approve`, `loans.decline`, `loans.markReturned` |
| Withdraw a request, cancel a loan before it starts | The borrower only | `loans.cancel` |
| See a loan | Its lender and borrower; admins see all | `loans.myRequests`, `loans.incoming`, `loans.all` |
| Grant Trusted Lender | Admins | `users.setTrustedLender` |
| Make someone an admin | The deployment's admin key (CLI or dashboard) | internal `users.setRole` |

The owner, not the borrower, marks a loan returned, because only the owner knows the tool has actually arrived. Approving a request declines any other pending requests for overlapping dates, and their borrowers are told. A borrower can't request dates that clash with an approved loan; an overdue loan counts as running until today, because the tool isn't back.

## Security and data minimisation

**Identity comes from the token, never from arguments.** No function takes a user id to act as. `tools.create` has no owner argument; the owner is always `ctx.viewer`. Profiles are created from the verified token's claims, and only a first name and a *verified* email are stored.

**Each person sees only what they need.**

- The public list returns `id`, `name` and `category`, nothing else. That's checked in a test that asserts the exact set of keys.
- On the signed-in board, owners appear by first name only.
- The other person's email appears on a loan only while it is *approved*, when the two of you need to arrange a hand-over. Before approval, and after return, a first name is enough.
- Admins see names, not contact details.
- The webhook to n8n carries exactly: the event and its id, the loan id (needed for the write-back), the recipient's first name and email, the other person's first name, the tool's name, the dates and a link. No descriptions, notes or user ids, and never the other person's email. The overdue endpoint is just as narrow.
- Errors meant for users are `ConvexError`s with a readable message. Anything unexpected reaches the browser as a generic error.

**Every automation call is signed, in both directions.**

```
X-LendLoop-Timestamp: <unix seconds>
X-LendLoop-Signature: v1=<hex HMAC-SHA256(key, "<timestamp>.<raw body>")>
```

- The receiver recomputes the HMAC over the **exact raw bytes** (n8n's webhook keeps the raw body for this), compares in constant time, and rejects timestamps more than 5 minutes off. Signing the timestamp together with the body stops replay outside that window and stops a body being moved onto a fresh timestamp. GET requests sign an empty body.
- **Each direction has its own key.** `N8N_WEBHOOK_SECRET` signs Convex → n8n and `AUTOMATION_API_SECRET` signs n8n → Convex, so one can be rotated without the other, and a message can't be bounced back the other way. A test checks that a request signed with the wrong direction's key is refused.
- Rejections get a plain 401 with no reason. The reason goes to the Convex log or the n8n execution. In n8n, a rejected call also fails its execution on purpose, so it shows up in the error workflow.
- The HTTP actions cap bodies at 16 KB, validate them against a schema, and check that an idempotency key belongs to the loan it claims. A key for loan A can't write activity onto loan B.

**Secrets stay out of code and out of the workflow files.**

- In Convex, the keys are deployment environment variables.
- In n8n, they're **encrypted n8n credentials** (a *Crypto* credential per key, plus the SMTP credential). The HMAC is computed by n8n's Crypto node from the credential, so no Code node ever handles a key.
- The exported workflow JSON references credentials by id and name only. There's no secret, no environment value and no URL with a token in it. I checked the JSON, and scanned every file in the repository for the real key values, before committing.
- The keys reach n8n through the one-shot `n8n-init` container ([`n8n/init`](n8n/init)), which reads `n8n/.env`, imports the credentials and deletes the plaintext it generated. **The long-running n8n container never has the secrets in its environment.**
- That's why `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` is acceptable here: workflows read three non-secret settings with `$env` (the Convex URL and two email addresses), and nothing else in that environment is sensitive. n8n's encryption key lives in its data volume, not in an environment variable.
- n8n and Mailpit are bound to `127.0.0.1` only.

## Reliability: retries, idempotency and failures

**Nothing is lost between a state change and its notification.** The outbox row commits in the same transaction as the loan change, and the delivery action is scheduled by that transaction. If the mutation fails, there's no stray email; if it succeeds, the event will be delivered or visibly fail. Delivery retries with backoff (10 s → 1 h, 6 attempts), and every attempt is recorded on the row.

**Retries never duplicate anything.**

| Where | Idempotency key | Effect |
| --- | --- | --- |
| Convex outbox | `loan:<loanId>:<event>`, unique per event | The same event can't be queued twice |
| n8n webhook | the event id, via *Remove Duplicates* across executions | A redelivered event doesn't send a second email |
| Convex write-back | `idempotencyKey`, unique in `loanActivity` | The first report creates the record; `sent` is final, so later reports change nothing; a `failed` record can be upgraded to `sent` by a successful retry and otherwise only counts attempts |
| Overdue endpoint | `overdue:<loanId>:<date>` | Loans already reminded today are left out, so re-running the workflow on the same day emails nobody twice; a failed reminder stays in the list and is retried |

Delivery semantics, plainly. A notification is sent *at most once* once n8n has accepted it (with three tries inside the run); if all three fail, the failure is recorded and ops is alerted rather than the email being retried for ever. A reminder is sent *at least once a day until it succeeds*. The only window for a duplicate reminder is n8n crashing between sending an email and recording it; closing that would need a claim-before-send step (see production).

**Failures are visible in four places.**

- **n8n's execution list.** Failed runs are kept for 14 days.
- **The error workflow,** which emails ops with a link to the failed execution. n8n runs error workflows for scheduled and webhook runs; a run you start by hand in the editor shows its error in place instead.
- **The app.** A failed email or reminder appears on the loan ("Overdue reminder to Peter failed, will retry tomorrow"), and an event that couldn't reach n8n at all shows as "Notification couldn't reach the mailer". Admins see the latest automation result for every loan.
- **The Convex logs,** for every retry and every rejected signature.

Inside the workflows, each HTTP and email node has *Retry on fail*. Email nodes route errors to a separate branch, so one bad address doesn't stop the other reminders; that branch records the failure and then raises it.

## Tests

```bash
npm test          # Convex functions, in memory (convex-test + Vitest)
npm run typecheck
npm run lint
```

The 46 tests in `convex/*.test.ts` run the real functions against an in-memory backend, signed in as different people.

- [`accessControl.test.ts`](convex/accessControl.test.ts): signed-out callers are refused. A user can't edit, remove, approve, decline or close loans on someone else's listing, or cancel someone else's request. Users don't see other people's loans or emails. Admin-only functions refuse ordinary users. Admins can't edit listings or decide loans. Arguments can't be used to impersonate anyone.
- [`loans.test.ts`](convex/loans.test.ts): date validation, clashes (including with overdue loans), auto-declining competing requests, the full loan lifecycle, and one notification per state change.
- [`automation.test.ts`](convex/automation.test.ts): the HTTP endpoints reject unsigned, mis-signed, stale, tampered and wrong-direction requests. Write-backs are idempotent; a failure then a success ends as one `sent` record. Already-reminded loans are left out. Activity shows on both sides of a loan.
- [`notifications.test.ts`](convex/notifications.test.ts): against a fake n8n, the payload is signed and minimal. Delivery retries through outages and then gives up with the reason recorded; 401s aren't retried; missing configuration fails clearly.
- [`signing.test.ts`](convex/signing.test.ts): the Web Crypto signer matches Node's `createHmac` (which n8n's Crypto node uses) byte for byte, and every malformed case is rejected.

## Seeing the automation and its failure paths

With everything running, request one of the demo tools as one user and approve it as another. Both emails appear in Mailpit within a second or two, and each loan card shows them under *Activity*.

```bash
# An unsigned call is refused, by n8n and by Convex
curl -i -X POST http://localhost:5678/webhook/lendloop/request-events -d '{}'
curl -i http://127.0.0.1:3211/automation/overdue-loans
```

The n8n call also fails its execution on purpose, and the error workflow emails `ops@lendloop.local` in Mailpit.

- **Overdue reminders.** After `npx convex run seed:demo`, open *LendLoop · Overdue reminders* in n8n and click **Execute workflow**. One borrower gets a reminder. Run it again and nobody does, because the loan was already reminded today.
- **A failed email.** Run `docker compose stop mailpit`, then trigger a reminder or a request. The failure is recorded on the loan and the run fails. Run `docker compose start mailpit`; the next reminder run sends the email and turns the same record into `sent`.

## Project layout

```
convex/
  schema.ts            tables and indexes
  functions.ts         userQuery / userMutation / adminQuery / adminMutation
  tools.ts loans.ts users.ts
  notifications.ts     outbox delivery to n8n (signing, retries)
  automation.ts        internal functions behind the n8n endpoints
  http.ts              signed HTTP actions: /automation/overdue-loans, /automation/activity
  lib/                 auth, signing, dates, validation, shared catalogue
  model/               availability and outbox helpers
  seed.ts              demo data (internal)
  *.test.ts            tests
src/
  app/                 routes: / (public), (app)/tools, listings, requests, incoming, admin
  components/          UI by feature (tools, loans, admin) and primitives (ui/)
  lib/                 formatting and small hooks
n8n/
  workflows/           exported workflows (no secrets)
  init/                credential and workflow import for docker compose
scripts/setup.mjs      local wiring: Clerk JWT template, secrets, Convex env
docker-compose.yml     n8n, n8n-init, Mailpit
```

## What I'd change for production

**Hosting and environments.** I'd run the Next.js app on Vercel, with a Convex production deployment and a Clerk production instance on our own domain. n8n would move to a managed host or n8n Cloud, with Postgres instead of SQLite, external task runners rather than the internal ones, TLS behind a reverse proxy, and only the webhook path exposed. I'd add separate staging and production keys everywhere, and preview deployments per pull request.

**Secrets.** Keys would live in a secret manager, with n8n's encryption key set explicitly from it instead of living in the data volume. I'd use n8n's external-secrets support rather than the import container, and drop `$env` access entirely by moving the three settings into that store. Key rotation would work without downtime: send a key id with the signature and accept the old and new keys for a short overlap.

**Users and privacy.** I'd sync users with Clerk webhooks (`user.updated` and `user.deleted`), so emails stay current and a deleted account is erased or anonymised everywhere. I'd also set retention periods for `outbox` and `loanActivity`, add a privacy notice, and let people choose which emails they get.

**Email.** Sending would go through a real provider (Postmark, SES) with SPF, DKIM and DMARC, HTML templates, bounce handling, and an unsubscribe for reminders.

**Reliability and operations.**

- Alerts to Slack or PagerDuty instead of an inbox.
- Convex log streams, Sentry in the app, and n8n log streaming into one place.
- A cron that re-drives outbox rows left pending (for example after a deploy interrupted an action), and an admin view of failed events with a *Retry* button.
- A claim-before-send step for reminders, to close the small duplicate window described above.
- Monitoring that the 08:00 run actually happened.

**Abuse and scale.**

- Rate limits on requests and listings per user (the Convex rate-limiter component).
- Reporting a listing.
- Pagination and a search index for the board.
- Denormalised availability, once there are thousands of tools.
- A time zone per neighbourhood instead of one per deployment.

**Delivery pipeline.** CI would run type-checking, lint and tests, and use gitleaks to scan for secrets, including in the workflow JSON. A check would fail the build if an exported workflow contains anything that looks like a credential value.
