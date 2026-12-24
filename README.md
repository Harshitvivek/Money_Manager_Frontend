# Money Manager frontend

[Payments on behalf and groups engineering specification v1](https://github.com/Harshitvivek/Money_Manager_Backend/blob/main/PAYMENTS_AND_GROUPS_SPEC_V1.md)
is maintained canonically in the backend repository. The link becomes
available when that documentation change is published; its APIs are proposals.

React and Vite frontend for the Money Manager application. Authentication,
the dashboard, accounts, categories, transactions, repayments, reports, profile
and settings use the backend API.

## Technology stack

React 19, Vite 7 and JavaScript/JSX; Tailwind CSS 4 and Lucide React for UI;
React Router for navigation; Axios and TanStack Query for API state; Zustand
for the in-memory session; React Hook Form and Zod for forms; Recharts for
charts; and ESLint for static checks.

## Sign-in experience

Sign-in uses a responsive green brand panel and white form panel, with a
decorative sample ledger on desktop and a compact brand header on mobile.
Registration retains its existing layout and shared controls.

After both credentials and profile are verified, sign-in immediately opens the
requested safe internal destination (or the dashboard). Immediately before
dashboard navigation, the form snapshots the button bounds, radius and color
in memory for one use. React Router's view transition keeps the login screen
stationary while a rounded opening in the login snapshot reveals the entire
app from the button (1.2 seconds on desktop, 1 second on mobile). The dashboard
remains live so exposed controls accept clicks during the reveal. The tint
clears early as dashboard data loads.
The origin follows scrolling and keyboard viewport changes until capture.
Unsupported browsers, unavailable or offscreen buttons, and other destinations
open directly. Dashboard sign-ins focus the main content even without motion. Pending requests
lock the form; failures keep feedback on the sign-in page. Reduced motion
skips the entrance and dashboard reveal.

## Transaction entry

The personal create/correct transaction form uses an amount-first layout with
Expense, Income and More controls and expandable notes. More exposes Lend, Borrow
and Transfer, with the selected type remaining visible when it closes. Account
and category rows open searchable, paginated picker sheets using the same active
record, account-group and category-type restrictions as the native reference selector.
The current selection remains identifiable outside search results. Selecting commits
only that field; Cancel, Escape and browser Back dismiss only the picker, restore
trigger focus, and preserve the transaction draft and scroll position. Other forms
retain their native reference selectors. On mobile the transaction opens as a full-height
sheet with one scrolling body and a persistent save action; on desktop it uses
a wide modal with the financial summary on the right. Transfers show From and To
accounts and an amount summary above Record transfer. Each picker excludes the
opposite account; the summary updates immediately from selected results and names
any missing From or To account. Lend and Borrow show their money direction, required
person account, and optional due date. Corrections retain the original date.
Long names remain visible in the account rows; the mobile summary abbreviates
each name separately (with its full text in the tooltip) so both directions,
the last field and the save action remain reachable above the keyboard. The ivory and evergreen
styles are scoped to personal transaction entry; Groups keeps its Terracotta theme.

The summary describes the expected money-account effect, not a balance estimate;
balances and references are still validated on save. Money accounts are optional
for expense, income, lend and borrow transactions. Transfers require both distinct
accounts, and forms opened from an account keep that account fixed. Amounts retain
their exact decimal value while being displayed in localized INR format.

## Window and selection motion

Shared dialogs, confirmations, and account/category pickers enter with a short
ease-out fade and rise (240ms for windows, 300ms for mobile sheets), then exit
in 180ms with a fading backdrop. Conditional callers use `AnimatePresence` so
closing finishes before unmounting. Closing dialogs become inert, preserve native
modal focus containment, and restore trigger focus without scrolling once closed.
Animations reverse safely when reopened; route unmounts clean up immediately.
Transaction More and notes disclosures fade in and out without resetting drafts.
Account/action menus and native details disclosures use the same short fade/rise
where `::details-content` transitions are supported (instant native fallback).
Reduced motion skips displacement and animation delays. Existing animated group
sheets and mobile navigation keep their own motion and theme. Native select and
date-picker windows remain controlled by the browser/operating system.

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

The cross-repository regression matrix and remaining Chunk 19 verification
gaps are tracked in the backend repository's
[Chunk 19 regression report](https://github.com/Harshitvivek/Money_Manager_Backend/blob/main/CHUNK_19_REGRESSION.md).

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

1. Configure `VITE_API_BASE_URL` **at build time**. For the included Vercel
   API rewrite, set it to `/api/v1` in Vercel's project environment variables
   for every deployed environment. The frontend defaults to `/api/v1` if the
   variable is unset. Do not set it to the backend's cross-origin URL, and do
   not put credentials or secrets in Vite environment variables.
2. Run `npm ci`, `npm run lint`, `npm test`, and `npm run build`. Deploy the
   generated `dist` directory to an HTTPS static host. `npm run preview` is
   for local inspection, not a production server.
3. Configure the static host to serve `index.html` for client-side routes,
   while routing `/api/v1` to the backend first when using a same-origin
   proxy. The included Vercel rewrite proxies `/api/v1/*` to the production
   backend before the SPA fallback. Terminate TLS with trusted certificates
   and use HTTPS to the backend or its trusted TLS-terminating gateway; the
   Vite development proxy and self-signed certificate are not production
   infrastructure. The checked-in rewrite points to production in every Vercel
   deployment; do not run seeded financial tests from Preview deployments until
   a separate staging rewrite/project points only to a disposable staging API.
4. Configure the backend's `FRONTEND_ALLOWED_ORIGINS` with the exact HTTPS
   frontend origin and deploy its credentialed CORS allowlist for
   `Authorization`, `Content-Type`, `X-CSRF-TOKEN`, and `Idempotency-Key`.
   Do not use wildcard origins with credentials. The backend sets Secure,
   HttpOnly, host-only refresh and CSRF cookies. The Vercel same-origin proxy
   makes these first-party cookies in browsers.
5. In isolated staging, verify HTTPS, SPA deep links, CORS preflight, login,
   refresh, logout, and a seeded financial workflow before release. Do not
   write production financial data except with explicit operator authorization
   and a specifically designated disposable test account. Configuration
   changes require rebuilding the static frontend.

Older saved group writes whose group or membership IDs may already have lost
precision cannot be safely retried. Keep the saved record, use its recovery
check, and contact support with the displayed request key if a result was
recorded. Do not submit a replacement unless recovery confirms it was not
applied.
An older pending invitation with a potentially rounded group ID is similarly
blocked; contact support with its displayed request key rather than resending.
Close older application tabs before upgrading. Resolve pending group financial
writes before rolling back: older frontend versions cannot safely read the
new identifier encoding or distinguish adjacent large IDs.

## Installable app (PWA)

Production builds include a web app manifest, icons in `public/`, and a
Workbox service worker generated by `vite-plugin-pwa` (configured in
`vite.config.js`). The service worker precaches only the static app shell; API
requests and financial data are never cached and always require the network.
New deployments prompt the user before activation. Reload is deferred while a
marked financial form is dirty; submitted uncertain writes remain in the
durable recovery flow and retry with their original idempotency key.

See the backend repository's [staged deployment runbook](https://github.com/Harshitvivek/Money_Manager_Backend/blob/main/DEPLOYMENT_RUNBOOK.md)
for the paired-release, staging, migration, and rollback checklist.

- Desktop Chrome/Edge: use the install icon in the address bar.
- Android Chrome: menu â†’ **Install app** / **Add to Home screen**.
- iOS Safari: Share â†’ **Add to Home Screen**.

Installation requires HTTPS (or `http://localhost`). The service worker is not
active during `npm run dev`; the self-signed development certificate also
prevents registration. To regenerate icons, edit `public/logo.svg` and run
`@vite-pwa/assets-generator` against it.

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

## Payments on behalf and debt settlement

These features appear only when `GET /capabilities` reports
`personalExpenseOperations` / `personalDebtPayments` as `true`. If that read fails
or an older backend lacks the endpoint, the features stay hidden. Every request
sends `X-Financial-Contract: 2`, so new composed rows (`ON_BEHALF`,
`DEBT_PAYMENT`) include `operationId`, `ownExpenseAmount` and `components`.
Strict response schemas reject a composed row missing these fields and a legacy
row carrying them. An empty `components` list is accepted only for `REVERSED`
operations, which have no current effects.

- **Someone paid for me** (`OTHER_PAID_FOR_ME`): enter only *my share*, the
  person who paid and an expense category. No money account changes; I owe the
  payer that amount.
- **I paid for someone** (`I_PAID_FOR_OTHERS`): the amount paid from a money
  account, one or more people's shares, and optionally my own share with its
  category. Shares must add up exactly to the amount paid.
- Effects are previewed by the backend (`POST .../preview`, `.../corrections/preview`,
  `.../reverse/preview`) when `GET /capabilities` reports `personalOperationPreview`.
  The form sends a debounced, key-less preview request only once it is locally valid
  (the correction reason is excluded). It shows the server's expense, money-account
  before/after balances, insufficient-balance warnings and debt before/after amounts.
  The reverse dialog shows the reversal preview. Without the capability, no effects
  are estimated in the browser. The only client arithmetic is exact minor-unit split
  balancing ("Not yet assigned" and **Fill remaining**). A preview reflects state at
  read time; saving re-validates.
- `/personal-operations/:id` shows effects, linked debts, revision history,
  **Correct** (`POST .../corrections` with `expectedRevision` and a reason) and
  **Reverse** (`POST .../reverse`). Settlements are never deleted: a correction
  or reversal after settlement adds an adjustment, which can turn the debt into
  a credit owed back.
- Repayments lists payments-on-behalf debts separately from cash loans.
  `/repayments/debts/:debtRef` shows history and records partial or full
  settlement (`POST /personal-debts/{origin:id}/payments`) against an active
  money account. The request sends the displayed debt's `expectedRevision`; if
    the debt changed meanwhile, the backend rejects it with `REVISION_CONFLICT`,
    the form shows that error, and you reload the debt before retrying. Settlements cannot be edited
  or reversed. Legacy `loan:` references redirect to the loan repayment screen.
- Ledger rows of these types cannot be edited from the transaction screen; they
  link to their operation instead. Dashboard and the lending report show the
  optional `directPersonal*` / `combined*` totals when the backend returns them.

The new writes (`personal-create`, `personal-correct`, `personal-reverse`,
`debt-payment`) use the same recovery record, Web Lock and same-key retry as
other financial writes. Recovery records written by the previous release are
still read and retried unchanged. A tab running the previous bundle cannot read
the new record kinds; it reports the recovery record as invalid and blocks new
writes rather than discarding the record. Reload that tab to resolve it.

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

## Groups identity

Groups is optional and appears in desktop and mobile navigation only when
`GET /capabilities` returns `groupIdentity: true` (backend flag
`FEATURE_GROUP_IDENTITY`). A missing field, `false`, or a failed capability read
hides it. `/groups` reports a successfully disabled feature separately from a
failed or invalid capability response. Both navigation and `/groups` offer retry;
a successful retry updates the same session. A missing endpoint on an older backend
is treated as a failed read, not proof that the feature is disabled.

Visiting Groups only reads `GET /users/me/group-identity`; activation happens
only when the user submits the form. Inactive users see an explanation, a
privacy summary and the username rules (3â€“30 ASCII letters, digits or
underscores, starting with a letter, case-insensitive, reserved names rejected,
immutable). The client checks these rules, but the server is authoritative:
`USERNAME_TAKEN` from the final `POST /users/me/group-identity` is shown on the
field even if the name looked valid.

Each activation sends exactly `{ "username" }` with an `Idempotency-Key`. The
key and normalized username are kept in local storage under
`money-manager:group-activation:<api>:<userId>` (not the financial recovery
record), serialized with a Web Lock across tabs. Retrying the same name after a
network error, 429, 503 or a reload reuses the key. The record is removed on
success, on a definitive rejection (`USERNAME_INVALID`, `USERNAME_TAKEN`,
`VALIDATION_ERROR`, `IDEMPOTENCY_PAYLOAD_MISMATCH`, `GROUP_IDENTITY_IMMUTABLE`,
`FEATURE_DISABLED`), or when an active identity is observed. It stores no
credentials.

Active users see their username and generated user code with copy buttons
(Clipboard API, then `execCommand`, then a selected field for manual copy) and
an empty group list. The same identity is shown on the Profile page. The opaque
`groupUserRef` and the mobile number are never displayed in Groups. Rename,
regenerate and deactivate are not offered.

## Groups and membership

Group lists, creation and management appear for activated users only when
`GET /capabilities` returns `groupMembership: true` (backend flag
`FEATURE_GROUP_MEMBERSHIP`). If the flag is false, existing groups stay
readable but write controls are hidden. Group expenses and balances are
described in "Group expenses" below; settlement actions are not part of this
release.

Routes:

- `/groups` lists your groups (paginated, 20 per page). It also has an
  invitation inbox (accept/decline), a "Join with a code" field and a create
  dialog. The dialog explains Shared expenses versus Business expenses and
  that type and currency (INR) can't be changed later.
- `/groups/join` previews an invite link (`POST /group-invite-links/preview`)
  and requires an explicit "Accept and join". It handles expired, revoked,
  used, already-member, left-member and removed-member cases. Removed members
  are told to ask for a direct invitation.
- `/groups/:groupId` shows a different view for each membership state:
  - Active members see the overview, members, activity and the management
    panels their role allows.
  - Members who left or were removed see a restricted view with only their own
    membership history, plus a note that history, balances and settlements are
    kept.
  - Unknown or invalid IDs show "Group not available"; malformed IDs are
    rejected without a request.

Invite links have the form `/groups/join#code=G-â€¦`. The code is in the URL
fragment, so it is never sent to the server in a URL or `Referer`. On load it
is moved into `sessionStorage` (`money-manager:group-invite`, per tab, 1-hour
expiry) and removed from the address bar. It is sent only in POST bodies, and
it is cleared after a successful join or a final error. If the user is signed
out or not activated, the stash survives login or registration and Groups
activation, then the join resumes. Login and registration return only to
internal paths (`safeReturnPath` rejects absolute, protocol-relative and
backslash URLs). A newly created link code is shown once with a copy action and
is never persisted.

Management controls depend on role:

| Action | Owner | Admin | Member |
|---|---|---|---|
| Invite people, create, rotate or revoke links, revoke invitations | Yes | Yes | No |
| Remove ordinary members | Yes | Yes | No |
| Appoint or demote admins, remove admins | Yes | No | No |
| Transfer ownership | Yes | No | No |
| Leave | No, transfer first | Yes | Yes |
| Archive or restore | Yes | No | No |

Hiding a control does not grant or deny anything; the backend is
authoritative. Consequential actions ask for confirmation and explain that
leaving or removal keeps debts and history. Archiving revokes pending
invitations and links. Restoring does not bring them back.

Writes send the latest `revision`. On `REVISION_CONFLICT`,
`GROUP_WRITE_CONFLICT` or `GROUP_ARCHIVED`, the app reloads the group and asks
the user to retry. Group creation and targeted invitations use an
`Idempotency-Key` stored with the request body in local storage under
`money-manager:group-write:<api>:<userId>:<scope>`. A retry after a network
error, timeout or reload reuses the same key and body. Invite links instead use
a fresh `clientRequestId` for each create or rotate.

Limitations: there is no group rename UI and no
notifications (the inbox is in-app only). The invite stash doesn't cross tabs.

## Group expenses

Expense posting is gated separately for each group type by `GET /capabilities`:
`groupSharedExpenses` for Shared expenses groups and `groupBusinessExpenses`
for Business expenses groups (backend flags `FEATURE_GROUP_SHARED_EXPENSES` and
`FEATURE_GROUP_BUSINESS_EXPENSES`). Posting also needs an active group and an
active membership. Reading expenses and balances does not depend on the flags.

Routes:

- `/groups/:groupId` shows an expenses list (filters: all, recorded by me, ones
  I share, status; paginated), balances and, for shared groups, pairwise "who
  owes whom" positions. Former members see only their own expenses, balance
  and positions.
- `/groups/:groupId/expenses/new` is the create form. The poster is always the
  payer (shared) or claimant (business); another payer can't be chosen.
  Categories belong to the group; owners and admins can add one inline.
- `/groups/:groupId/expenses/:expenseId` shows the details, shares or the
  business claim, and the expense's revision history.
- `/groups/:groupId/expenses/:expenseId/correct` and `.../reverse` are the
  author-only correction and reversal pages (see below).

Shared groups choose the participants (the payer can be left out) and a split:
equal, exact amounts or percentages (up to 4 decimal places). Business groups
show a work expense with no participants or split; the preview states that the
business owes the claimant the full amount and that colleagues owe nothing.
Member, group-category and private-account pickers search and page on the server
while retaining selected values. In large groups, explicitly select participants;
at most 200 may share one expense. Historical report filters include former
members. Deploy the backend version that supports `search` on group members and
categories before this frontend; older backends ignore those filters.

All money figures come from the backend. The form checks formats and shows
progress text such as "Allocated 99.9999% of 100.0000%" using exact decimal
helpers, never JavaScript floating-point arithmetic. A debounced
`POST /groups/:groupId/expenses/preview` returns the canonical shares, the
rounding explanation and the resulting debts. Post is enabled only while the
preview matches the exact current form and the group revision. The preview
reserves nothing; the server checks everything again on posting.

Posting uses the existing financial recovery slot as a typed
`group-expense-create` operation (one slot per user and API, guarded by the
same browser lock), so it can't run concurrently with a pending personal
operation. An uncertain result (network error, timeout, 408, 429 or 5xx) is
retried from the banner with the same `Idempotency-Key` and body. Records from
earlier releases still load and retry unchanged. On `REVISION_CONFLICT` or
`MEMBER_INACTIVE`, the group and members are reloaded, members who left are
removed from the selection with a notice, and a fresh preview is required.

Recording a group expense never moves a personal account or changes personal
reports; the form and details page say so. Only group queries (expenses,
details, balances, positions, activity) are invalidated after a post.

Limitations: no personal account linking. Settlements are described in
[Group settlements and reimbursements](#group-settlements-and-reimbursements).

### Corrections, reversals and history

Only the member who posted an expense can correct or reverse it, and only while
they are an active member of an active (not archived) group, the expense is
still posted, and the group type's posting capability is on. Owners and admins
cannot change another member's expense; the detail page shows **Correct
expense** / **Reverse expense** only to the author, and the pages explain why a
change is unavailable when opened directly. The backend enforces the same rules.

- **Correct** starts from the current version, including participants who have
  since left (they can be kept, re-shared or dropped, never newly added). The
  author enters the complete corrected expense and a required reason (1â€“500
  characters). A debounced, keyless
  `POST .../expenses/:expenseId/corrections/preview` (the reason is not sent)
  shows the before and after versions, the adjustments that will be appended
  and each affected balance before â†’ after. If the change leaves the author
  owing money back (an earlier offset already covered more than the new
  amount), a callout says so: it is a balance in the other direction, never
  clamped or deleted. The preview is skipped while the form still equals the
  current version. Save is enabled only while the preview matches the exact
  form, the group revision and the expense revision.
- **Reverse** shows the reversal preview (`.../reverse/preview`), asks for a
  reason and explains that the expense stays visible, marked Reversed, and stops
  counting in totals. It is a visible event, not a deletion.
- **History** (`GET .../revisions`, newest first, paginated) lists every
  posting, correction and reversal with actor, time, reason, the version and
  its balance changes. Former members see only their own part.

Both writes are typed recovery operations (`group-expense-correct`,
`group-expense-reverse`) in the same single financial recovery slot, carrying
the expected group and expense revisions, so an uncertain result is retried
with the same key and body. A stale revision (`REVISION_CONFLICT`, for example
another tab saved first) or `GROUP_EXPENSE_REVERSED` reloads the expense and
restarts the form from the latest version with an explanation. Only the group's
queries are invalidated; no personal account or report changes.

## Group settlements and reimbursements

Enabled only when the authenticated capabilities response reports
`groupSettlements: true` (backend `FEATURE_GROUP_SETTLEMENTS`). Every screen
states that it **records a payment already made outside the app**; nothing is
sent, and a proposal is never shown as paid until the other side confirms it.

Routes:

- `/groups/:groupId/settlements` - pending inbox (items waiting for you and
  items waiting for the other side), corrections to confirmed payments, open
  balances and full history with a state filter. Shared groups call this
  **Settle up**; business groups call it **Reimbursements**.
- `/groups/:groupId/settlements/new?position=&member=` - propose a payment for
  one exact directed balance. Shared groups: either the debtor or the creditor
  proposes and the other one confirms. Business groups: the employee or an
  active owner/admin proposes for the business; the opposite side confirms.
- `/groups/:groupId/settlements/:settlementId` - details, confirm/reject/
  withdraw, the immutable receipt with its expense allocations, compensations
  and transition history.

Rules shown in the UI (the backend remains authoritative):

- Business pages show which business the representatives act for. Nobody can
  confirm their own reimbursement; if an owner/admin claimant is the only
  representative, the page explains that the owner can appoint another admin
  from **Members â†’ Make admin**.
- Former members keep a restricted view and can still settle their own
  historical balances. Archived groups still accept settlements.
- Correction-created reverse credits (the other party now owes back) and
  invalidated proposals are shown with their reason.
- A wrong confirmed payment is never edited or deleted. Either party may
  propose a compensation (capped at the uncompensated amount, with a reason);
  only the other party confirms it, after which an offset is appended.

Amounts are entered as text and validated and previewed in exact paise; the
"Full amount" button copies the backend outstanding. If the balance or its
revision changes before submit (`POSITION_STALE`, `REVISION_CONFLICT` and
similar), the page reloads it, shows before/now figures and requires
**Review latest balance**; the entered amount is never changed silently.

Writes use the single financial recovery slot with typed kinds
`group-settlement-propose`, `group-settlement-respond`,
`group-compensation-propose` and `group-compensation-respond`. Uncertain
results retry with the same key and body; a definitive stale rejection ends
the operation and a new submission gets a new key. Only the group's queries are
invalidated; personal accounts and reports do not change.

Limitations: no per-item action flags from the backend (controls are derived
from roles and the server rejects anything else); pending compensations are
discovered from the 10 most recent confirmed receipts; position lookup pages
through at most 1,000 positions per member; no notifications; no personal
account linking yet.

### Group reports and dashboard activity

When `GET /capabilities` reports `groupReports: true`, each group has a
**Reports** page with backend-generated date-scoped summaries, category
breakdowns, member/category/status filters, searchable paginated expense
activity, and the existing current balance/position panels. Expense totals use
the current effective revision and expense date; a correction is not counted
as another expense. Confirmed settlement and compensation totals use their
own dates, while pending proposals are excluded. Business reimbursements are
shown separately from spend and are never treated as income or another
expense. Former members see only their entitled history.

The personal dashboard's **Group-only activity** section is independently
labelled and paginated. It displays group expense entries only; it is not
included in personal income, expenses, account balances, or net position.
Group pages and these reports never expose another member's private account,
category, or balance. The backend flag `GROUP_REPORTS_ENABLED` defaults to
false; when the capability is off, report navigation and dashboard activity
are hidden and direct report access explains that the feature is unavailable.