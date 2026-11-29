# SecureBank

A full-stack, three-tier, Dockerized banking application: registration and login, a bank account per user, deposits, withdrawals, money transfers between customers, and a complete transaction history.

> **Educational project — not a production-certified financial system.** It does not connect to any real banking rails and must never be used with real customer funds or real financial data. See [Limitations](#limitations).

---

## Contents

1. [Architecture](#architecture)
2. [Technology stack](#technology-stack)
3. [Quick start](#quick-start)
4. [Environment configuration](#environment-configuration)
5. [API documentation](#api-documentation)
6. [Database schema](#database-schema)
7. [How money moves safely](#how-money-moves-safely)
8. [Security measures](#security-measures)
9. [HTTPS](#https)
10. [Testing](#testing)
11. [Local development without Docker](#local-development-without-docker)
12. [Troubleshooting](#troubleshooting)
13. [Limitations](#limitations)

---

## Architecture

```
                       Docker network "frontend-net"      Docker network "backend-net" (internal)
                      ┌─────────────────────────────────┐ ┌──────────────────────────────────────┐
┌─────────┐  HTTP     │  TIER 1 – Presentation          │ │ TIER 2 – Application   TIER 3 – Data │
│ Browser │──:8080───▶│  Nginx                          │ │ Express.js API         MySQL 8       │
└─────────┘           │   ├─ serves the built React SPA │ │  ├─ JWT auth            ├─ users      │
                      │   └─ /api/* ─ reverse proxy ────┼─┼─▶├─ validation          ├─ accounts   │
                      └─────────────────────────────────┘ │  ├─ transaction logic ─▶├─ transactions│
                                                          │  └─ audit logging       ├─ ledger_entries
                                                          │                         ├─ idempotency_keys
                                                          │                         └─ audit_logs │
                                                          └──────────────────────────────────────┘
```

**Browser → Nginx/React frontend → Express backend → MySQL database**

| Tier | Responsibility | Exposed to the host? |
|---|---|---|
| **1 – Presentation** (React + Nginx) | UI, client-side form validation, serves static files, proxies `/api/*` to the backend, adds security headers and a first layer of rate limiting. | **Yes** – the only published port (`8080` by default) |
| **2 – Application** (Node.js + Express) | Authentication, authorization, input validation, **all** financial calculations and balance updates, audit logging. | No – reachable only through Nginx |
| **3 – Database** (MySQL 8) | Durable storage, constraints, immutability triggers. | No – on an `internal` network with no outside route |

The frontend never calculates or changes a balance. It sends a request and displays what the backend returns; the client-side checks are only for fast feedback and are repeated server-side.

---

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router, Axios, Tailwind CSS 4, Vite |
| Web server | Nginx (unprivileged image) |
| Backend | Node.js 24 LTS, Express 5, `mysql2` (connection pool), `jsonwebtoken`, `bcrypt`, `zod`, `helmet`, `cors`, `express-rate-limit`, **`decimal.js`** |
| Database | MySQL 8.0 |
| Containers | Docker, Docker Compose v2 |
| Tests | Jest, Supertest |

---

## Quick start

**Prerequisites:** Docker with Compose v2 (`docker compose version`), and `openssl` for the helper script.

```bash
cd securebank

# 1. Create .env with freshly generated random secrets
./scripts/setup-env.sh
#    (or manually: cp .env.example .env and replace every placeholder)

# 2. Build and start the whole stack
docker compose up -d --build

# 3. Wait until all three services are healthy, then open the app
docker compose ps
open http://localhost:8080        # or just visit it in your browser
```

Register a new user, deposit some demo money, then register a second user in a private window and transfer money using their 12-digit account number (shown on their dashboard).

Useful commands:

```bash
docker compose logs -f backend          # structured JSON logs, including audit events
docker compose exec database mysql -u root -p securebank   # SQL shell (root password is in .env)
docker compose down                     # stop (data is kept in the db_data volume)
docker compose down -v                  # stop AND delete all data
```

The database schema (`database/schema.sql`) is applied automatically the **first time** the database container starts with an empty volume.

---

## Environment configuration

All configuration is read from `.env` (never committed; see `.env.example`). No secret is baked into any image or source file.

| Variable | Default | Purpose |
|---|---|---|
| `NODE_ENV` | `production` | Runtime mode. |
| `PORT` | `5000` | Express listen port (container-internal). |
| `DB_HOST` | `database` | MySQL host — the Compose **service name**. |
| `DB_PORT` | `3306` | MySQL port. |
| `DB_USER` | `bankuser` | Application database user (privileges only on `DB_NAME`). |
| `DB_PASSWORD` | `change_me` | **Replace.** Password for `DB_USER`. |
| `DB_NAME` | `securebank` | Database name. |
| `JWT_SECRET` | `replace_with_strong_secret` | **Replace.** ≥ 32 random characters. In production the API **refuses to start** with a short or placeholder secret. Generate: `openssl rand -hex 48`. |
| `JWT_EXPIRES_IN` | `1h` | Token lifetime. |
| `DB_ROOT_PASSWORD` | `change_me_root` | **Replace.** MySQL root password (used for first-time init only). |
| `FRONTEND_PORT` | `8080` | Host port for the web UI. |
| `BCRYPT_ROUNDS` | `12` | bcrypt cost factor. |
| `CORS_ORIGIN` | *(empty)* | Extra cross-origin browser origins allowed to call the API, comma-separated. Empty is correct for the bundled setup (same-origin via Nginx). Never use `*`. |
| `FORCE_HTTPS` | `false` | If `true`, the API rejects requests that did not arrive over HTTPS (see [HTTPS](#https)). |

`docker compose` refuses to start if `DB_*` passwords or `JWT_SECRET` are missing, instead of silently using weak defaults.

---

## API documentation

Base path: `/api`. All bodies are JSON. Responses use a consistent envelope:

```jsonc
// success
{ "success": true,  "data": { ... } }
// failure
{ "success": false, "error": { "code": "INSUFFICIENT_FUNDS", "message": "…", "details": [ … ] } }
```

Money values are **always strings** with two decimals (`"125.50"`) so they never pass through floating-point numbers. Requests may send amounts as strings (`"125.50"`) or JSON numbers (`125.5`); more than 2 decimal places, zero, negatives and exponent notation (`1e3`) are rejected. Per-transaction maximum: `1,000,000.00`.

Authenticated routes need `Authorization: Bearer <token>`.

### Authentication

| Method & path | Auth | Description |
|---|---|---|
| `POST /api/auth/register` | – | Create a user **and** their checking account. Returns `{ user, account, token }`. |
| `POST /api/auth/login` | – | Returns `{ user, token }`. Wrong password and unknown email give the same generic `401`. |
| `GET /api/auth/profile` | ✔ | Returns `{ user }`. |
| `PUT /api/auth/profile` | ✔ | Update `fullName` and `phone`. |

Register body: `{ "fullName": "Ada Lovelace", "email": "ada@example.com", "password": "Passw0rd!x", "phone": "+1 555 123 4567" }`
Password rules: 8–72 characters with a lowercase letter, an uppercase letter and a digit.

### Accounts

| Method & path | Description |
|---|---|
| `GET /api/accounts` | The caller's accounts. |
| `GET /api/accounts/balance` | `{ balances: [{ accountId, accountNumber, balance, currency }] }`. |
| `GET /api/accounts/:id` | One account — **only if it belongs to the caller**, otherwise `404`. |

### Transactions

Every `POST` below **requires an `Idempotency-Key` header** (8–100 characters: letters, digits, `-`, `_` — a UUID works well). See [Idempotency](#idempotency).

| Method & path | Body | Description |
|---|---|---|
| `POST /api/transactions/deposit` | `{ amount, description?, accountId? }` | Credit the caller's account. |
| `POST /api/transactions/withdraw` | `{ amount, description?, accountId? }` | Debit the caller's account; `422 INSUFFICIENT_FUNDS` if the balance is too low. |
| `POST /api/transactions/transfer` | `{ toAccountNumber, amount, description?, fromAccountId? }` | Move money to another account (12-digit number). |
| `GET /api/transactions/history` | query: `page` (1), `limit` (1–100, default 20), `type` (`DEPOSIT`\|`WITHDRAWAL`\|`TRANSFER`) | Paginated, newest first. |
| `GET /api/transactions/:id` | – | One transaction — only if it involves one of the caller's accounts, otherwise `404`. |

Example:

```bash
TOKEN=$(curl -s localhost:8080/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"ada@example.com","password":"Passw0rd!x"}' | jq -r .data.token)

curl -s localhost:8080/api/transactions/deposit \
  -H "authorization: Bearer $TOKEN" \
  -H "idempotency-key: $(uuidgen)" \
  -H 'content-type: application/json' \
  -d '{"amount":"250.75","description":"Salary"}'
```

```json
{ "success": true,
  "data": {
    "transaction": { "id": "17", "referenceId": "c265f001-…", "type": "DEPOSIT", "direction": "CREDIT",
                     "amount": "250.75", "status": "COMPLETED", "description": "Salary",
                     "toAccountNumber": "794895354658", "createdAt": "2026-11-24T14:54:48.000Z" },
    "balance": "250.75" } }
```

A transaction is shown from the caller's point of view (`direction`: `CREDIT`, `DEBIT`). The other party is identified **only by account number** — never by name or email.

### Idempotency

Networks fail and users double-click. If a client is unsure whether a request was applied, it re-sends it with the **same** `Idempotency-Key`:

| Situation | Result |
|---|---|
| First request | `201`, money moves once. |
| Same key + same payload again | `200` + header `Idempotent-Replayed: true`, the **original** response, no second movement. |
| Same key + **different** payload | `422 IDEMPOTENCY_KEY_REUSED`. |
| Request failed and rolled back | The key is *not* consumed; retrying with it is fine. |
| Simultaneous duplicates | Serialized; exactly one is applied, the rest replay its result. |

The React app generates a key per submission and keeps it across retries after network errors.

### Common error codes

| HTTP | `error.code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_AMOUNT`, `AMOUNT_TOO_LARGE`, `SAME_ACCOUNT`, `IDEMPOTENCY_KEY_REQUIRED`, `INVALID_JSON` | Bad input. `details[]` lists each field. |
| 401 | `AUTH_REQUIRED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS` | Missing/invalid/expired token or wrong login. |
| 403 | `CORS_NOT_ALLOWED` | Cross-origin request from an unlisted origin. |
| 404 | `ACCOUNT_NOT_FOUND`, `RECIPIENT_NOT_FOUND`, `TRANSACTION_NOT_FOUND`, `NOT_FOUND` | Missing **or not yours** (indistinguishable on purpose). |
| 409 | `EMAIL_TAKEN`, `REQUEST_IN_PROGRESS` | Conflict. |
| 422 | `INSUFFICIENT_FUNDS`, `IDEMPOTENCY_KEY_REUSED`, `ACCOUNT_NOT_ACTIVE`, `CURRENCY_MISMATCH`, `BALANCE_LIMIT_EXCEEDED` | Understood but not allowed. |
| 429 | `RATE_LIMITED`, `AUTH_RATE_LIMITED`, `TRANSACTION_RATE_LIMITED` | Slow down. |
| 500 | `INTERNAL_ERROR` | Generic; details are logged server-side only. |

`GET /api/health` (no auth) returns `{"status":"ok"}` after a successful `SELECT 1`; the container health checks use it.

---

## Database schema

Defined in [`database/schema.sql`](database/schema.sql).

| Table | Purpose | Key points |
|---|---|---|
| `users` | Customers | `email` unique; only a bcrypt `password_hash` is stored. |
| `accounts` | One or more accounts per user | `account_number` unique (12 random digits); `balance DECIMAL(18,2)`; `CHECK (balance >= 0)` so the **database itself** refuses a negative balance; FK → `users`. |
| `transactions` | One row per money movement | `reference_id` unique UUID; `transaction_type` (`DEPOSIT`/`WITHDRAWAL`/`TRANSFER`); nullable `from_account_id` / `to_account_id` (a deposit has no source, a withdrawal no destination); `CHECK (amount > 0)`. |
| `ledger_entries` | Double-entry style ledger | A deposit writes one `CREDIT`; a withdrawal one `DEBIT`; a transfer writes a `DEBIT` on the sender **and** a `CREDIT` on the recipient. |
| `idempotency_keys` | Duplicate-request protection | `UNIQUE (user_id, idempotency_key)`; stores a hash of the request and the original response. |
| `audit_logs` | Security/audit trail | Registrations, logins (success and failure), every transaction, rejections. |

**Immutability.** `BEFORE UPDATE`/`BEFORE DELETE` triggers on `transactions`, `ledger_entries` and `audit_logs` raise an error, so history cannot be edited or erased through SQL — not even by a bug in the application. The API exposes no endpoint that modifies these tables. (A privileged administrator could still drop the triggers; see [Limitations](#limitations).)

**Indexes:** unique keys listed above, plus `accounts(user_id)`, `transactions(from_account_id, created_at)`, `transactions(to_account_id, created_at)`, `ledger_entries(transaction_id)`, `ledger_entries(account_id, created_at)`, and audit-log lookups. All foreign keys are enforced (InnoDB).

---

## How money moves safely

All logic is in `backend/src/services/transactionService.js`.

**Exact arithmetic.** Amounts are parsed from their string form with a strict regex and handled with `decimal.js`; `DECIMAL(18,2)` is read back as a string. No floating-point arithmetic is ever applied to money (so `0.10 + 0.20` is exactly `0.30`).

**Transfer sequence** (deposit and withdrawal follow the same pattern with one account):

1. The JWT identifies the sender; the amount is validated.
2. The sender's account is resolved *by ownership* (no way to pass someone else's account id), and the recipient by account number. Same-account and cross-currency transfers are rejected; an early balance check fails fast.
3. A MySQL transaction begins.
4. **Both account rows are locked with `SELECT … FOR UPDATE` in ascending id order.** Always locking in the same order means two opposite transfers (A→B and B→A) can never deadlock.
5. With the rows locked, status, ownership and balance are **re-checked** (the earlier check is only an optimization).
6. The sender is debited and the recipient credited; one `transactions` row and two `ledger_entries` rows are written.
7. The idempotency record is completed and the transaction **commits**.
8. Any error at any point → **full rollback**: balances, transaction, ledger and idempotency claim all disappear together.

Because the row lock is held until commit, concurrent withdrawals cannot both pass the balance check — 10 simultaneous withdrawals of 30 against a balance of 100 always yield exactly 3 successes.

---

## Security measures

| Area | Implementation |
|---|---|
| Passwords | bcrypt (cost 12), max 72 chars (bcrypt's limit), strength rules; login does a dummy hash comparison for unknown emails to avoid a timing side-channel. |
| Sessions | Signed JWT (HS256, algorithm pinned on verify, `exp` enforced). |
| Input validation | `zod` schemas on every route; unknown fields stripped; free text stripped of control characters; strict body size limit (10 kB). |
| SQL injection | Prepared/parameterized queries only; identifiers are never built from user input. |
| IDOR | Accounts and transactions are always looked up through the caller's own account ids; other users' resources return the same `404` as missing ones. |
| Rate limiting | Express: global, auth (30 / 15 min / IP) and financial (30 / min / IP) limiters. Nginx: 20 req/s per IP on `/api`. |
| Headers | Helmet on the API; Nginx adds a strict Content-Security-Policy (no inline scripts/styles), `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, and `Cache-Control: no-store` for API responses. |
| CORS | Deny-by-default for cross-origin requests; same-origin and the explicit `CORS_ORIGIN` list only. |
| Error handling | One central handler. Clients get safe `code`/`message` pairs; SQL errors, stack traces and credentials are only logged server-side. |
| Data exposure | `password_hash` never leaves the database layer; counterparties are shown by account number only. |
| Audit logging | `audit_logs` table (append-only) + structured JSON logs. Failed logins record the attempted email and IP; passwords and tokens are never logged. |
| Containers | Non-root users, read-only backend filesystem, all Linux capabilities dropped, `no-new-privileges`, MySQL on an internal-only network and **not published**, health checks and restart policies on every service. |
| Secrets | Only via `.env`; production refuses a weak/placeholder `JWT_SECRET`; `.env` is git- and docker-ignored. |

---

## HTTPS

Never run a bank over plain HTTP outside local development. The stack ships an HTTPS option using [Caddy](https://caddyserver.com/), which obtains and renews certificates automatically:

```bash
# in .env:  FORCE_HTTPS=true
DOMAIN=bank.example.com docker compose -f docker-compose.yml -f docker-compose.tls.yml up -d --build
```

* A public `DOMAIN` needs DNS pointing at the host and ports 80/443 reachable (Let's Encrypt).
* For a local trial use `DOMAIN=localhost`; Caddy uses its internal CA (your browser will warn until you trust it).
* The override stops publishing the plain-HTTP port. With `FORCE_HTTPS=true` the API answers any request lacking `X-Forwarded-Proto: https` with `426`.
* Behind a TLS proxy, Nginx sees the proxy's IP; see the commented `set_real_ip_from` lines in `frontend/nginx.conf` to rate-limit by real client IP.

If you prefer a cloud load balancer or another reverse proxy, terminate TLS there, forward to the `frontend` service on port 8080, and send `X-Forwarded-Proto: https`.

---

## Testing

The suite (Jest + Supertest) runs against a **real MySQL** database, because row locking, transactions, triggers and constraints are exactly what is being tested. It never touches the app's data volume.

**Option A – everything in Docker (recommended):**

```bash
docker compose -f docker-compose.test.yml run --rm tests
docker compose -f docker-compose.test.yml down -v     # clean up
```

**Option B – on the host** (Node 22+):

```bash
docker compose -f docker-compose.test.yml up -d testdb   # MySQL on 127.0.0.1:3307
cd backend && npm ci && npm test
```

Connection settings default to `127.0.0.1:3307`, user `bankuser`, DB `securebank_test` (override with `DB_*` environment variables).

What is covered (59 tests):

| File | Covers |
|---|---|
| `auth.test.js` | Registration, duplicate email, weak input, login, generic credential errors, expired / forged / `alg:none` / garbage tokens, profile, SQL-injection payloads. |
| `deposit.test.js` | Credit + ledger entry, exact decimal math, rejected amounts (zero, negative, 3 decimals, exponent, over limit), missing auth / idempotency key, IDOR. |
| `withdraw.test.js` | Debit, exact-balance withdrawal, **insufficient balance** (no trace left behind), IDOR, **concurrent withdrawals cannot overdraw**, access control on accounts/transactions, pagination and filters. |
| `transfer.test.js` | Transfer + debit/credit ledger pair, recipient view, invalid recipients, IDOR, **duplicate requests** (replay, equivalent amounts, key reuse, simultaneous duplicates, retry after failure), **concurrent transfers** (no overdraft; opposite directions with no deadlock and conserved totals), **database rollback** (an injected failure mid-transfer leaves balances, transactions, ledger and idempotency key untouched), triggers blocking UPDATE/DELETE, `CHECK` blocking negative balances. |
| `security.test.js` | CORS (same-origin, foreign, look-alike hosts), security headers, JSON 404s, malformed/oversized bodies. |

Rate limiting is disabled when `NODE_ENV=test` so the suite can fire bursts of requests.

---

## Local development without Docker

```bash
# Database: reuse the test database container
docker compose -f docker-compose.test.yml up -d testdb

# Backend (terminal 1)
cd backend && npm ci
DB_HOST=127.0.0.1 DB_PORT=3307 DB_USER=bankuser DB_PASSWORD=testpass DB_NAME=securebank_test \
JWT_SECRET=dev-secret-dev-secret-dev-secret-1234 NODE_ENV=development RATE_LIMIT_DISABLED=true \
node src/server.js

# Frontend (terminal 2) – Vite proxies /api to localhost:5000
cd frontend && npm ci && npm run dev      # http://localhost:5173
```

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `docker compose` says `Set JWT_SECRET in .env` (or a DB variable) | `.env` is missing or incomplete. Run `./scripts/setup-env.sh`. |
| Backend container restarts; logs show `JWT_SECRET must be a random value…` | The placeholder is still in `.env`. Use `openssl rand -hex 48`. |
| Backend log: `database not ready, retrying` | Normal for the first ~30 s while MySQL initializes. If it never ends, check `docker compose logs database`. |
| `Access denied for user 'bankuser'` after changing `DB_PASSWORD` | MySQL only reads credentials when it first creates its volume. Either restore the old password or reset with `docker compose down -v` (**deletes all data**). |
| Tables are missing / schema changes are not applied | `schema.sql` runs only on an **empty** data volume. `docker compose down -v` then `up -d --build` (**deletes all data**). |
| `port is already allocated` on 8080 | Set `FRONTEND_PORT=8081` (or any free port) in `.env`. |
| Browser shows `502 Bad Gateway` | Backend not healthy yet or crashed: `docker compose ps`, `docker compose logs backend`. |
| `429 Too Many Requests` | Rate limit hit. Wait a minute (auth limiter: 15 minutes). |
| `403 Origin not allowed` when calling the API from another site/port | Add that origin to `CORS_ORIGIN`, or use the Nginx URL (same-origin). |
| `426 HTTPS_REQUIRED` | `FORCE_HTTPS=true` but the request reached the API over plain HTTP. Use the TLS override or set it back to `false` for local use. |
| Tests fail with `ECONNREFUSED 127.0.0.1:3307` | The test database isn't up: `docker compose -f docker-compose.test.yml up -d testdb` and wait for `healthy`. |
| Want to inspect the data | `docker compose exec database mysql -u root -p securebank` → `SELECT * FROM accounts;` |

---

## Limitations

This project demonstrates sound engineering practice for an educational setting. Before any real-world use it would still need, at minimum:

* **Regulatory & operational controls** — KYC/AML, fraud detection, dispute handling, statements, reconciliation against external systems, monitoring and alerting.
* **Stronger authentication** — multi-factor authentication, account lockout / adaptive throttling, password reset and email verification, refresh-token rotation and server-side session revocation (access tokens here simply expire).
* **Token storage** — the SPA keeps the JWT in `localStorage`, which is exposed to any XSS bug. The strict CSP mitigates this, but an `HttpOnly`, `SameSite` cookie plus CSRF protection is the safer production design.
* **Tamper-evidence** — immutability is enforced by triggers and application behavior; a database administrator could still alter data. Production ledgers add hash chaining, write-once storage and independent audit.
* **Infrastructure hardening** — managed/replicated database with backups and point-in-time recovery, TLS between all tiers, secret management (Vault / cloud KMS) instead of an `.env` file, image scanning, log shipping.
* **Scale** — single-instance deployment; failed attempts are recorded in the audit log rather than as `FAILED` transactions; one currency per transfer; no scheduled or international payments.
* **Account enumeration** — registering with an existing email returns `409`, which reveals that the email exists (a common usability trade-off).
* **Independent review** — no penetration test or third-party security audit has been performed.

Do not integrate real payment rails or process real customer money with this code.
# securebank
