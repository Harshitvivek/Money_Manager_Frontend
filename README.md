# Money Manager frontend

React and Vite frontend for the Money Manager application. Authentication,
the dashboard, accounts, categories, transactions, repayments, reports, profile
and settings use the backend API.

## Technology stack

React 19, Vite 7 and JavaScript/JSX; Tailwind CSS 4 and Lucide React for UI;
React Router for navigation; Axios and TanStack Query for API state; Zustand
for the in-memory session; React Hook Form and Zod for forms; Recharts for
charts; and ESLint for static checks.

## Requirements

Node.js 22.13 or newer (or a compatible newer Node.js release) and npm.

## Getting started

```sh
npm install
npm run dev
```

Open the URL printed by Vite. To check the project or create a production build:

```sh
npm run lint
npm test
npm run build
npm run preview
```

## Environment

`VITE_API_BASE_URL` defaults to `http://localhost:8080/api/v1` when unset.
The shared `.env.development` sets it to `/api/v1` for Vite development and
proxies requests to `VITE_DEV_PROXY_TARGET` (default `http://localhost:8080`).
Use the printed **HTTPS** `localhost` URL: the backend's CSRF and refresh
cookies are Secure, HttpOnly and host-only. The development server generates
a self-signed certificate, so the browser must accept it for local development.
Do not use that certificate for production or disable certificate checks
globally.

The backend must allow the exact frontend origin (for example
`https://localhost:5173`) in `FRONTEND_ALLOWED_ORIGINS`. The dev proxy forwards
the browser's Origin, so this is required even with the proxy. The backend
allows `Authorization`, `Content-Type`, `X-CSRF-TOKEN`, and `Idempotency-Key`.
Deploy and restart the updated backend before using separate-origin financial
writes. Never use wildcard origins with credentials. Direct
cross-origin deployments require an HTTPS API endpoint and browser support for
the relevant cookies.

Override settings in an untracked `.env.local`; restart Vite after changing
environment files. Do not put secrets in the shared `.env.development`.
Vite exposes `VITE_` variables to browser code, so do not
put secrets in them. Production hosting needs its own HTTPS configuration and
an appropriate `VITE_API_BASE_URL`; the development proxy is not a production
server.

## Production deployment

1. Configure `VITE_API_BASE_URL` **at build time**, for example in an
   untracked `.env.production.local`: use `https://api.example.com/api/v1`
   for a separate API origin, or `/api/v1` for an HTTPS same-origin reverse
   proxy. Do not put credentials or secrets in Vite environment variables.
2. Run `npm ci`, `npm run lint`, `npm test`, and `npm run build`. Deploy the
   generated `dist` directory to an HTTPS static host. `npm run preview` is
   for local inspection, not a production server.
3. Configure the static host to serve `index.html` for client-side routes,
   while routing `/api/v1` to the backend first when using a same-origin
   proxy. Terminate TLS with trusted certificates and use HTTPS to the backend
   or its trusted TLS-terminating gateway; the Vite development proxy and
   self-signed certificate are not production infrastructure.
4. Configure the backend's `FRONTEND_ALLOWED_ORIGINS` with the exact HTTPS
   frontend origin and deploy its credentialed CORS allowlist for
   `Authorization`, `Content-Type`, `X-CSRF-TOKEN`, and `Idempotency-Key`.
   Do not use wildcard origins with credentials. The backend sets Secure,
   HttpOnly, host-only refresh and CSRF cookies; cross-site deployments also
   depend on browser third-party-cookie policy.
5. Verify HTTPS, SPA deep links, CORS preflight, login, refresh, logout, and
   a safe end-to-end financial workflow in the target environment before
   release. Configuration changes require rebuilding the static frontend.

## Session behavior

Use `/register` to create an account, then sign in at `/login`. Registration
does not sign the user in. Both forms take ten Indian national digits and send
the number with the displayed `+91` prefix. The backend performs final validation.

Startup fetches the CSRF token, refreshes the session, and loads the profile
from the backend's documented `GET /users/me` endpoint. An invalid refresh
session opens the sign-in screen; network or configuration errors instead
offer a retry. The requested `/auth/me` endpoint does not exist in this
backend. Access and CSRF tokens stay in memory; the browser manages the
HttpOnly refresh cookie. Protected 401s share one refresh and retry once.
Where available, Web Locks serialize login, refresh, and single-session logout
across same-origin tabs; logout-all is not serialized. Without Web Locks,
refreshes in different tabs can race and trigger the backend's replay protection.

Signing out clears local state and cached queries even if the server is
unreachable. A warning appears if revocation fails; single-session logout can
be retried from the login screen, while logout-all requires signing in again
to retry. A session may return after reload until the server successfully
revokes it. OTP is not implemented. The tests use controlled authentication
responses and do not require an account or a running backend.

## Structure

- `src/app`: routing and application pages.
- `src/api`: API clients.
- `src/components/common` and `src/components/layout`: shared UI and layouts.
- `src/features`: feature modules.
- `src/hooks`, `src/store`, `src/schemas`, `src/utils`, `src/assets`: shared
  hooks, state, schemas, utilities, and assets.

The root URL redirects to `/dashboard`. On smaller screens navigation is
available in a drawer.

Shared UI components live in `src/components/common`. Form controls accept
`label`, `hint`, and `error` props as well as native control props. `Modal` and
`ConfirmDialog` are controlled with `open` and `onClose`; confirmation actions
are supplied by the caller. `Table` wraps native table content in a horizontally
scrollable container. `AmountDisplay` requires a currency code for nonempty
amounts; `DateDisplay` accepts date-only ISO strings, timestamps, or Date objects.
Theme tokens and global focus styles are defined in `src/index.css`.

## API integration

All API clients use the configured `/api/v1` base and the backend's response
envelope. Auth and profile use `/auth/*` and `/users/me`; financial modules
use `/dashboard/*`, `/accounts`, `/categories`, `/transactions`,
`/repayments`, and `/reports/*`. Server-side filters and pagination follow
the backend controller contracts. Financial mutations invalidate the affected
transaction, balance, statement, dashboard, repayment and report queries.
Financial totals and statement balances come from backend responses rather
than independent frontend calculations.

## Dashboard

The dashboard uses the five `/dashboard` endpoints. It also requests paginated
`/accounts?accountGroup=CUSTOM` and `/repayments/outstanding` (separately for
`ACTIVE` and `PARTIALLY_REPAID` loans). The dashboard accounts response excludes
custom accounts; the account list has no current balance for them, so they are
shown as tracking-only without a balance. Loan totals are not the same as
person-account net balances: they exclude opening balances and are not netted
by person.

Amounts are displayed in INR (`en-IN`), as selected for this frontend; the API
does not provide currency metadata. Financial responses are parsed without
converting JSON decimals to JavaScript numbers, preserving large values in text.
The chart uses approximate numeric values only for bar proportions; displayed
amounts remain exact. Dashboard sections load independently, cache results for
one minute, and can be manually refreshed.

Account create, update and archive/restore mutations use
`meta: { affectsDashboard: true }` to invalidate dashboard queries on success.
Future financial mutations must use the same tag; untagged mutations do not
trigger dashboard invalidation.

## Accounts

The accounts page uses backend search, group/type/status filters, sorting and
pagination. List balances come from the dashboard accounts endpoint rather than
per-account requests. Detail pages load the account, balance and statement
endpoints separately. The statement API returns an unpaginated ledger with
transaction IDs and revision/entry kinds, not transaction descriptions or dates.
Corrections and reversals remain visible as ledger entries.

Money accounts require a type and non-negative opening balance; person accounts
support signed opening balances; custom accounts start at zero and are tracking
only. Only name and description can be changed after creation. Account writes
invalidate account and dashboard queries; archived accounts remain visible.

## Categories

Categories support backend search, type/status filters and pagination. Both
name and type are sent when creating or editing; the backend rejects type
changes once a category has transaction history. Deactivation preserves
historical references. There is no delete action.

Category mutations invalidate category and dashboard queries. Future transaction
forms can use `activeCategoryOptions(type, page)` from
`src/features/categories/categoryQueries.js` for paginated, type-specific active
categories; consumers must account for additional pages and avoid offering
inactive or differently typed categories for new transactions.

## Transactions and recovery

Transactions use server-side filters and pagination.
Active money and person account detail pages also offer **Add transaction**,
with the current account fixed in its applicable role (source for transfers).
New transactions and corrections require a nonblank description.
Account and category filters accept IDs, including historical inactive or archived references.
Financial selections for new transactions and corrections are paginated and
checked against active accounts and categories before submission; the backend
remains authoritative for balance, dependencies and validation. Repayments are
displayed separately and cannot be corrected or reversed from this screen.

Each transaction create, correction, reversal or repayment has a unique idempotency key. A pending
request and its key are stored in browser local storage, scoped to the signed-in
user and configured API, before sending. This includes financial details but
not credentials or tokens, and remains after logout until the operation is
resolved. Avoid using a shared browser profile for sensitive financial data.
Web Locks serialize same-browser operations; a secure
context, Web Locks, random UUIDs and working local storage are required. If a
result is uncertain, new transaction operations are blocked until the saved
request is retried with the same key. A definite server rejection may be retried
with the same key or replaced by a changed request with a new key. Never clear
browser storage or change backend targets while a request is unresolved: doing
so can prevent safe recovery. If retries remain inconclusive, check the backend
transaction history and seek support before initiating another operation.

## Repayments

The repayment overview uses backend loan totals and paginated outstanding loans,
including fully settled records. The due-date filter is an exact date. Repayment
history can be viewed globally or for an original loan. The backend derives the
repayment direction; the form refreshes the selected loan through paginated
outstanding results and compares the entered amount with the backend's remaining
amount before sending. The backend remains authoritative for concurrent changes,
account status, outstanding amounts and insufficient funds.

Repayments share the transaction recovery record and Web Lock, so an unresolved
write of either kind blocks new financial operations until retried. Local recovery
stores request details and keys, not credentials. The backend's repayment API
does not provide deletion or a single-loan outstanding endpoint.

## Reports, profile and settings

Reports use `/reports/monthly-summary`, `/reports/category-summary`,
`/reports/account-statement`, and `/reports/lending-borrowing`. Statements and
loan details are paginated; opening, running and closing balances come from the
backend. The lending report's `personId` filter affects the loan list only:
the backend returns global totals even when a person is selected. Charts use
approximate numbers for proportions, while textual values retain exact precision.

Profile editing sends only `displayName` to `PUT /users/me`. Changing the
password revokes all refresh sessions in the backend, so the frontend clears
the current session and prompts for sign-in. Existing access tokens on other
devices may remain usable until they expire. Logout and logout-all use the
existing session and CSRF handling; a failed revocation is reported on login.
