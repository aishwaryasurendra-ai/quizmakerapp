Date created: 2026-08-25
Date last modified: 2026-08-25

# Register, Login, and Logout - Technical PRD

## Overview/Problem

Quiz Maker is a greenfield app for teachers who will eventually collaborate on a shared repository of multiple-choice questions. There is no user identity yet: no user table, no registration or login, and no way to distinguish one teacher from another. This first phase solves only that gap. Teachers must be able to create an account, sign in, and sign out so later sprints can attach questions to real users. Multiple-choice question authoring is not part of this phase; after a successful register or login the teacher lands on a stub MCQ page.

---

## Hypothesis

We believe that a D1-backed user table plus register, login, and logout HTTP endpoints will give teachers a working identity layer so later sprints can attach shared MCQ work to named accounts without reworking auth from scratch.

---

## Scope

### In Scope

- Cloudflare D1 database bound as `DB`, created and wired in `wrangler.jsonc`
- `users` table migration: primary key, first name, last name, username, email, password hash (and salt)
- Unique username and unique email; username may be the same value as email
- User service in `src/lib/services/` with create, update, delete, and the reads those operations (and login) require
- HTTP POST endpoints for register, login, and logout
- Client-side hashing of the entered password before it is sent in the POST body; server stores a salted hash, never plaintext
- Register page and login page using existing shadcn/ui primitives
- After successful register or login, redirect to a stub MCQ page
- Logout returns the teacher to the login page
- Validation errors and duplicate username/email surfaced in the UI
- Test-driven development with **Vitest** as the unit-test framework: each implementation phase starts with failing tests (red) and is complete only when those tests pass (green) and the related acceptance criteria hold

### Out of Scope

- Multiple-choice question create, edit, list, or share
- Social login (Google, Microsoft, GitHub, and similar)
- Token-based authentication (JWTs, access/refresh tokens)
- Session management (cookies, server sessions, Durable Object sessions)
- Route protection / middleware that blocks unauthenticated access to `/mcq`
- Email verification, password reset, and “remember me”
- Profile-edit or account-deletion UI (service methods exist; no screens this phase)
- Roles, permissions, or multi-tenancy beyond a flat `users` table
- Rate limiting and CAPTCHA

### Cut

- **JWT or signed cookie after login** — this phase explicitly excludes tokens and sessions; success is a redirect only
- **Using email as the only identifier (no username column)** — both username and email are required; email may be reused as the username value
- **bcrypt / argon2 npm packages** — Workers-compatible Web Crypto (SHA-256 on the client, PBKDF2 with salt on the server) avoids a new native-crypto dependency
- **Server Actions instead of HTTP POST** — the product requirement is HTTP POST for register and login
- **Guarding `/mcq`** — without sessions there is no durable auth to check; the stub page is reachable by URL
- **`@cloudflare/vitest-pool-workers`** — unit tests mock D1/`getCloudflareContext()` under jsdom. A Workers test pool changes how the whole suite runs; do not add it unless explicitly agreed

---

## Test-Driven Development

This sprint is implemented **red → green**. Do not write production code for a phase until that phase’s tests exist and fail for the right reason.

**Framework**: Vitest (not installed in the starter). First time tests are needed, add the project’s standard harness (see Dependencies) and `npm run test` / `npm run test:watch`.

**Rules** (from the repo testing skill):

- Colocate tests: `src/lib/foo.ts` → `src/lib/foo.test.ts`; UI → `*.test.tsx`
- Assert observable behavior and side effects, not implementation trivia. No `expect(true).toBe(true)` and no assertions that cannot fail
- Cover failure paths (validation, missing user, unique conflict, bad hash), not only the happy path
- Each test must pass in isolation. `vi.clearAllMocks()` in `beforeEach`
- Unit tests must not hit a real network, real D1, or a real model provider. Mock `@opennextjs/cloudflare` / the db module; keep D1 behind `src/lib/`
- Mock `server-only` if a module imports it
- React: `@testing-library/react` + `userEvent`; query by role and accessible name. Do not render Server Components with Testing Library
- `vite-tsconfig-paths` is required so `@/` resolves in tests

**Phase gate**: A phase is COMPLETED only when (1) its tests were observed failing before the implementation existed, (2) `npm run test` is green for that phase’s files, and (3) the matching acceptance criteria are satisfied. Green tests plus unchecked acceptance criteria is not done.

---

## Technical Requirements

### Database Schema

Add a D1 database (suggested name `quizmakerapp-db`) and bind it as `DB` in `wrangler.jsonc`. Create the schema with a Wrangler migration. Apply **locally only** (`npx wrangler d1 migrations apply <db> --local`). Do not apply to remote.

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_username ON users (username);
CREATE INDEX idx_users_email ON users (email);
```

| Column | Type | Notes |
|--------|------|--------|
| `id` | TEXT PK | UUID-like hex from SQLite `randomblob` |
| `first_name` | TEXT NOT NULL | |
| `last_name` | TEXT NOT NULL | |
| `username` | TEXT NOT NULL UNIQUE | May equal `email` |
| `email` | TEXT NOT NULL UNIQUE | Stored lowercased |
| `password_hash` | TEXT NOT NULL | PBKDF2 digest of the **client-hashed** password |
| `password_salt` | TEXT NOT NULL | Per-user random salt (hex) |
| `created_at` / `updated_at` | DATETIME | Server-managed |

Plaintext passwords must never be written to D1.

### API Endpoints

All mutating routes live under `src/app/api/`. Validate bodies with Zod before calling the user service. Database access stays in `src/lib/services/`; route handlers do not call `env.DB` directly.

#### POST /api/register

Creates a user. Password in the body is the **client SHA-256 hex digest**, not plaintext.

**Request Body:**
```json
{
  "firstName": "Ada",
  "lastName": "Lovelace",
  "username": "ada@school.edu",
  "email": "ada@school.edu",
  "passwordHash": "hex-encoded-sha-256-of-entered-password"
}
```

`username` may be any unique handle, including the same string as `email`.

**Response:**
- Success (201):
```json
{
  "id": "…",
  "firstName": "Ada",
  "lastName": "Lovelace",
  "username": "ada@school.edu",
  "email": "ada@school.edu"
}
```
  Never return `passwordHash`, `password_hash`, or `password_salt`.
- Error (400): validation failure (missing fields, invalid email, passwordHash not 64 hex chars)
- Error (409): username or email already taken
- Error (500): unexpected server error

#### POST /api/login

Looks up the user by username **or** email (single identifier field). Re-hashes the posted client digest with the stored salt and compares.

**Request Body:**
```json
{
  "identifier": "ada@school.edu",
  "passwordHash": "hex-encoded-sha-256-of-entered-password"
}
```

**Response:**
- Success (200): same public user object as register (no secrets)
- Error (400): validation failure
- Error (401): unknown identifier or hash mismatch — use one generic message: `"Invalid username or password"`
- Error (500): unexpected server error

No cookie, JWT, or session is set. The client redirects on 200.

#### POST /api/logout

No session to invalidate this phase. The handler exists so the UI has a stable contract.

**Request Body:** none (empty JSON object allowed)

**Response:**
- Success (200): `{ "ok": true }`
- Error (500): unexpected server error

The client then navigates to `/login`.

#### GET /api/users, PUT, DELETE

Not exposed as public HTTP this phase. Update and delete are **service methods only**, for later screens.

### User Interface Requirements

Use App Router pages under `src/app/`. Forms are Client Components so they can hash with Web Crypto before `fetch`. Use existing shadcn/ui: Button, Input, Label, Card, Field.

#### Home (`/`)

- Redirect to `/login` (no marketing landing this phase).

#### Register (`/register`)

- Fields: first name, last name, username, email, password, confirm password
- Validation (client, then again on the server):
  - All fields required
  - Email must be a valid email format
  - Username: non-empty, trimmed; may equal email
  - Password: minimum 8 characters
  - Confirm password must match password
- On submit: SHA-256 hash the password in the browser; POST `/api/register` with `passwordHash` (never send plaintext or confirm password)
- Success: redirect to `/mcq`
- Duplicate username/email: inline error from 409
- Link to `/login` for existing accounts

#### Login (`/login`)

- Fields: identifier (username or email), password
- On submit: SHA-256 hash the password; POST `/api/login`
- Success: redirect to `/mcq`
- 401: generic invalid-credentials message
- Link to `/register`

#### Stub MCQ (`/mcq`)

- Placeholder copy that this page will support question creation in a later sprint
- Logout control: POST `/api/logout`, then navigate to `/login`
- No question forms, lists, or API calls this phase
- Not auth-gated (no sessions)

#### Error handling (all auth pages)

- Disable submit while the request is in flight
- Show server and network failures in the form, not only the console
- Do not echo the password or hash back into the DOM after submit

---

## Implementation Phases

Each phase below follows the same order: **write tests (red) → implement (green) → confirm acceptance criteria**. Do not mark a phase COMPLETED while its tests are skipped, empty, or were never seen failing.

### Phase 1: Database - COMPLETED

**Objective**: D1 exists locally, the `users` table can be migrated, and Vitest is the project test runner.

**Testing plan (red first)**:
1. Install Vitest and the standard harness (`vitest`, `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `vite-tsconfig-paths`). Add `vitest.config.ts` and `test` / `test:watch` scripts as in `.cursor/skills/testing/SKILL.md`. The user has standardized on Vitest for this sprint.
2. Add `src/lib/users-schema.test.ts` (or `migrations/users-schema.test.ts`) that **reads the migration SQL from disk** and asserts observable schema facts:
   - `CREATE TABLE users` exists
   - Columns: `id` (PRIMARY KEY), `first_name`, `last_name`, `username`, `email`, `password_hash`, `password_salt`, `created_at`, `updated_at`
   - `username` and `email` are UNIQUE
3. Add a test that `wrangler.jsonc` defines a `d1_databases` binding named `DB` (parse the file; do not call Wrangler or a remote API).
4. Run `npm run test`: these tests **must fail** until the migration and binding exist.

**Tasks (green)**:
1. Create the D1 database with Wrangler and add the `d1_databases` binding `DB` to `wrangler.jsonc`
2. Run `npm run cf-typegen` so `env.DB` is typed
3. Create a migration for `users` and apply it with `--local` only
4. Re-run `npm run test` until Phase 1 tests pass
5. Add empty placeholders to `.dev.vars.example` if any new vars are introduced (none expected for D1 binding itself)

**Deliverables**:
- Vitest config and npm test scripts
- Failing-then-passing schema/binding tests
- `wrangler.jsonc` D1 binding (`database_id` is a local placeholder until `wrangler d1 create` is run)
- `migrations/0001_create_users.sql`
- Updated `cloudflare-env.d.ts` via cf-typegen only (do not hand-edit)

**Phase complete when**: Phase 1 tests green; local migration applied; `DB` binding present.

**Done (2026-08-25)**: Tests went red (no migration, no `d1_databases`) then green. Local apply succeeded. Remote D1 was not created (account mutation deferred).

### Phase 2: User service - PLANNED

**Objective**: All user persistence goes through one service.

**Testing plan (red first)**:
1. Add `src/lib/password.test.ts`. Assert:
   - `hashPasswordForStorage(clientHash)` returns a hash and salt; hash ≠ client SHA-256 and ≠ plaintext
   - Same client hash + same salt verifies; wrong client hash does not
   - Two calls produce different salts (and therefore different stored hashes)
2. Add `src/lib/services/user-service.test.ts`. Mock `getCloudflareContext` / the db module with an in-memory fake (Map or mocked `prepare().bind().all()`). **Do not talk to real D1.** Assert:
   - `create` persists first name, last name, username, email (lowercased), and does not store plaintext or the raw client hash as `password_hash`
   - `create` allows username equal to email
   - `create` throws a typed conflict when username or email is duplicate
   - `findById` / `findByUsername` / `findByEmail` / `findByIdentifier` (username **or** email) return the user or `null`
   - `update` changes profile fields and, when `passwordHash` is present, rotates salt and hash
   - `delete` removes the user; subsequent find returns `null`
   - Public/service return values never include `password_hash` or `password_salt` (if a public mapper exists)
3. Run tests: they **must fail** (modules missing or unimplemented). Then implement.

**Tasks (green)**:
1. Add `src/lib/db.ts` (or equivalent) that obtains `env.DB` via `getCloudflareContext()` from `@opennextjs/cloudflare`
2. Add password helpers using Web Crypto only: client hash shape, random salt, PBKDF2, constant-time compare
3. Implement `src/lib/services/user-service.ts`: `create`, `update`, `delete`, `findById`, `findByUsername`, `findByEmail`, `findByIdentifier`
4. Use prepared statements with numbered placeholders (`?1`, `?2`)
5. Map UNIQUE constraint failures to a typed conflict error for 409
6. Re-run `npm run test` until Phase 2 tests pass

**Deliverables**:
- User service and password helpers plus colocated Vitest files
- No `'use client'` imports of these modules

**Phase complete when**: password + user-service tests green; create/update/delete behavior matches tests.

### Phase 3: API endpoints - PLANNED

**Objective**: Register, login, and logout work over HTTP POST.

**Testing plan (red first)**:
1. Add `src/lib/validators/auth.test.ts` for Zod schemas: valid bodies pass; missing fields, invalid email, and `passwordHash` that is not 64 hex chars fail.
2. Add route tests colocated with handlers (e.g. `src/app/api/register/route.test.ts`, `login/route.test.ts`, `logout/route.test.ts`). Call the exported `POST` with `Request` objects. Mock the user service. Assert:
   - Register 201: public profile only (no `passwordHash` / `password_hash` / `password_salt`); service `create` called with the posted client hash
   - Register 400 on invalid JSON/body; 409 when service reports conflict
   - Login 200 on verify success with username or email identifier; 401 with generic `"Invalid username or password"` on unknown user or bad hash (same message both ways)
   - Login 400 on invalid body; response sets no `Set-Cookie` and body contains no JWT
   - Logout 200 `{ "ok": true }`
3. Run tests **red**, then implement handlers.

**Tasks (green)**:
1. Propose adding **Zod** for request validation (required by project Next.js conventions; do not add it until agreed — except Vitest, already chosen)
2. Implement `src/app/api/register/route.ts`, `src/app/api/login/route.ts`, `src/app/api/logout/route.ts`
3. Register: validate → create user → 201 public profile
4. Login: validate → lookup → verify hash → 200 or 401
5. Logout: 200 `{ ok: true }`
6. Re-run `npm run test` until Phase 3 tests pass

**Deliverables**:
- Three route handlers and validator tests
- Shared Zod schemas (e.g. `src/lib/validators/auth.ts`)

**Phase complete when**: validator + route tests green; status codes and secret-omission match the API section.

### Phase 4: UI - PLANNED

**Objective**: Teachers can register, log in, land on the stub, and log out.

**Testing plan (red first)**:
Extract client forms into testable components (pages may stay thin). Use Testing Library + `userEvent`. Mock `fetch` and Next.js `useRouter` (or equivalent navigation). Assert:
1. **Register** (`src/components/auth/register-form.test.tsx` or similar): required fields and labels; confirm-password mismatch does not POST; on submit, `fetch` to `/api/register` with `passwordHash` of 64 hex chars and **no** plaintext password / confirm field in the JSON; success navigates to `/mcq`; 409 shows an inline error.
2. **Login** (`login-form.test.tsx`): identifier + password; POST `/api/login` with hashed password only; success → `/mcq`; 401 shows generic invalid-credentials text and does not navigate.
3. **MCQ stub** (`mcq-page` client chrome or `logout-button.test.tsx`): logout POSTs `/api/logout` then navigates to `/login`; no question CRUD controls.
4. Do not attempt to render Server Component `page.tsx` files in jsdom if they only re-export; test the client components.
5. Run tests **red**, then build the UI.

**Tasks (green)**:
1. Replace the starter home page with a redirect to `/login`
2. Build `/register` and `/login` forms; hash with `crypto.subtle.digest("SHA-256", …)` before POST
3. Build `/mcq` stub with logout
4. Wire success redirects and error display
5. Re-run `npm run test` until Phase 4 tests pass

**Deliverables**:
- `src/app/register/page.tsx`
- `src/app/login/page.tsx`
- `src/app/mcq/page.tsx`
- Client form components under `src/components/` (feature-grouped, not edits to generated `src/components/ui/`)
- Colocated `*.test.tsx` files

**Phase complete when**: UI unit tests green; forms hash before POST and redirect as specified.

### Phase 5: Verification - PLANNED

**Objective**: Confirm the sprint against the full suite, lint/build, acceptance criteria, and a real browser path.

**Testing plan**:
1. Run the **entire** Vitest suite (`npm run test`). All Phase 1–4 tests must remain green (no skipped “TODO” tests).
2. Spot-check that tests still fail if a critical assertion is inverted (if in doubt, break one assertion briefly) so the suite is not hollow.
3. Browser (not a substitute for unit tests): register, duplicate email/username, login success and failure, logout, `/mcq`. Confirm D1 rows store hashes and salts, not plaintext.
4. `npm run lint` and `npm run build`. Use `npm run preview` for Workers/D1 runtime; `npm run dev` will not surface all Workers issues.

**Tasks**:
1. `npm run test`, `npm run lint`, and `npm run build`
2. Manual browser pass of the flows above
3. Check off acceptance criteria only when verified
4. Update this PRD’s phase statuses and Current Status

**Deliverables**:
- Full Vitest run passing
- Lint and build results recorded
- Acceptance criteria checked off only when verified

**Phase complete when**: full `npm run test` green, lint/build green, browser checks done, acceptance criteria marked.

---

## Technical Implementation Details

### Key Files

- `wrangler.jsonc` — D1 `DB` binding
- `migrations/` — `users` table
- `src/lib/db.ts` — Cloudflare context → D1
- `src/lib/password.ts` — SHA-256 (document client algorithm), PBKDF2, salt, compare
- `src/lib/services/user-service.ts` — create, update, delete, lookups
- `src/lib/validators/auth.ts` — Zod schemas for register/login bodies
- `src/app/api/register/route.ts` — POST register
- `src/app/api/login/route.ts` — POST login
- `src/app/api/logout/route.ts` — POST logout
- `src/app/register/page.tsx` — registration UI
- `src/app/login/page.tsx` — login UI
- `src/app/mcq/page.tsx` — stub MCQ page
- `src/components/` — auth form client components
- `vitest.config.ts` — Vitest + jsdom + `@/` via `vite-tsconfig-paths`
- Colocated `*.test.ts` / `*.test.tsx` — one test file per subject (schema, password, user-service, validators, routes, forms)
- `.dev.vars.example` — placeholders if any secrets/vars are added

### Implementation Patterns

**Client (before POST):**
```typescript
async function hashPasswordForPost(plaintext: string): Promise<string> {
  const bytes = new TextEncoder().encode(plaintext);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
```

**Server (store / verify):**
- Generate a new random `password_salt` on create and on password update
- `password_hash = PBKDF2(passwordHashFromClient, salt)` via Web Crypto
- Login: load user by identifier, PBKDF2 the posted hash with stored salt, compare in constant time
- Never log request bodies that contain `passwordHash`

**D1 queries:**
```typescript
const { results } = await db
  .prepare("SELECT * FROM users WHERE username = ?1 OR email = ?1 LIMIT 1")
  .bind(identifier)
  .all();
const user = results[0];
```

**User service surface:**
```typescript
create(input: { firstName; lastName; username; email; passwordHash })
update(id, patch) // may include passwordHash → new salt + hash
delete(id)
findById(id)
findByUsername(username)
findByEmail(email)
findByIdentifier(identifier) // username or email
```

### Important Notes

- D1 is server-only. Do not import the user service or `getCloudflareContext` into `'use client'` components.
- Client SHA-256 is **not** a substitute for a salted KDF. It only keeps plaintext out of the POST body. The database must still store PBKDF2(salt, clientHash), not the client hash alone.
- Client-side hashing does not stop replay of a stolen `passwordHash`. Sessions/tokens are out of scope; document this as a known limitation.
- `npm run dev` uses Node; D1 and Workers behavior need `npm run preview`.
- Ask before adding Zod (or any other dependency). Prefer Web Crypto over new hashing libraries.
- Do not deploy. Do not apply D1 migrations with `--remote`.
- Do not hand-edit `cloudflare-env.d.ts`, `next-env.d.ts`, or `package-lock.json`.
- Update and delete on the service are in scope for the module; HTTP and UI for them are not.
- Implement under TDD: tests first (red), then code (green). Vitest is the unit-test standard. Mock Cloudflare/D1; do not add `@cloudflare/vitest-pool-workers` without agreement.
- User has chosen Vitest for this sprint. Still propose **Zod** (and any other non-test library) before adding it.

---

## Acceptance Criteria

- [ ] A teacher can register with first name, last name, username, email, and password and is redirected to `/mcq`
- [ ] Username may be identical to email and still persist as two columns
- [ ] Duplicate username or duplicate email is rejected with a clear error and no second row
- [ ] Entered password is hashed in the browser before POST; network payload has `passwordHash`, not plaintext
- [ ] D1 `users.password_hash` is not plaintext and not the raw client SHA-256 without salt/KDF
- [ ] A teacher can log in with username **or** email plus password and is redirected to `/mcq`
- [ ] Wrong password or unknown user returns 401 with a generic message and does not redirect
- [ ] Logout from `/mcq` calls POST `/api/logout` and returns the teacher to `/login`
- [ ] `/mcq` is a stub only (no question CRUD)
- [ ] User service supports create, update, and delete
- [ ] No JWT, cookie session, or social login is implemented
- [ ] Each implementation phase was developed red → green in Vitest; `npm run test` passes for the full suite
- [ ] Unit tests do not call real D1 or the network; they mock the db/`getCloudflareContext` boundary
- [ ] `npm run lint` and `npm run build` succeed after implementation

---

## Success Metrics

| Metric | Target | How Measured |
|--------|--------|--------------|
| Registration completion | A new teacher can create an account in one submit without a 5xx | Manual pass on `/register` + D1 row present |
| Login success path | Existing teacher reaches `/mcq` with correct credentials | Manual pass on `/login` |
| Credential failure | Invalid login never reaches `/mcq` | Manual 401 case |
| Secret storage | Zero plaintext passwords in D1 | Inspect local D1 after register |
| Phase boundary | No MCQ authoring UI or APIs shipped | Code review of `/mcq` and `src/app/api/` |
| TDD gate | Phase tests fail before impl, pass after | Vitest run at start and end of each phase |

This phase has no production telemetry yet; metrics are verified manually.

---

## Dependencies

### External Dependencies

- **Cloudflare D1** — `users` persistence (`DB` binding)
- **Wrangler** — database create, migrations (local apply only), types
- **Web Crypto** — client SHA-256 and server PBKDF2 (platform API, not an npm package)

### Internal Dependencies

- **Next.js App Router** — pages and `src/app/api/*/route.ts`
- **`@opennextjs/cloudflare` `getCloudflareContext()`** — D1 access
- **shadcn/ui** — Button, Input, Label, Card, Field (do not hand-edit generated UI sources)
- **Zod (proposed)** — request validation; add only after agreement
- **Vitest (chosen)** — unit tests; add with `@vitejs/plugin-react`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`, `vite-tsconfig-paths` per `.cursor/skills/testing/SKILL.md`

### Environment

- D1 binding `DB` in `wrangler.jsonc` (not a secret)
- No auth provider keys this phase
- If any secret is added later, put local values in `.dev.vars` and a blank key in `.dev.vars.example`

---

## Risks and Mitigation

### Technical Risks

- **Risk**: Client-only hash compared bitwise to a stored SHA-256 (no server salt) makes a stolen DB row equal to the login secret.
- **Mitigation**: Always PBKDF2 the client hash with a per-user salt before insert and before compare.

- **Risk**: `npm run dev` hides D1/Workers failures.
- **Mitigation**: Verify register/login against local D1 with `npm run preview`.

- **Risk**: UNIQUE violations surface as 500s.
- **Mitigation**: Catch D1 constraint errors in the service and return 409.

- **Risk**: Timing leakage on login (different paths for unknown user vs bad password).
- **Mitigation**: Same 401 message; hash a dummy value when no user exists so work is similar.

- **Risk**: Tests that cannot fail (always-true assertions) mark a phase green without proving behavior.
- **Mitigation**: Assert HTTP status, payloads, and side effects listed in each phase’s testing plan; unit tests mock D1, never a live database.

### User Experience Risks

- **Risk**: Teachers expect `/mcq` to stay logged in across refresh; there is no session.
- **Mitigation**: Stub copy can stay silent this sprint; do not imply a persisted session. Next sprint should add real auth.

- **Risk**: Username vs email confusion on login.
- **Mitigation**: One identifier field labeled “Username or email”.

- **Risk**: Hashing in the browser fails on insecure origins (`crypto.subtle` unavailable).
- **Mitigation**: Develop on `localhost`; show a clear error if `crypto.subtle` is missing.

---

## Troubleshooting Guide

Populate with real incidents during implementation. Starters:

### D1 binding is undefined

**Problem**: Register/login throw when accessing `env.DB`.
**Cause**: Missing `d1_databases` in `wrangler.jsonc`, types not regenerated, or running a code path that is not the Workers/OpenNext runtime.
**Solution**: Add the binding, run `npm run cf-typegen`, apply migrations locally, retry with `npm run preview` if needed.
**Code Reference**: `wrangler.jsonc`

### UNIQUE constraint on username or email

**Problem**: Register returns 500.
**Cause**: Constraint error not mapped to 409.
**Solution**: Map D1 constraint failures in the user service; show a field-level message on the form.

### Login always fails after register

**Problem**: 401 with a just-created account.
**Cause**: Client hash algorithm differs from what login expects, or email not lowercased consistently, or identifier lookup uses the wrong column.
**Solution**: One shared client hash helper; lowercase email on write and on lookup; `findByIdentifier` checks username and email.

### Vitest cannot resolve `@/` imports

**Problem**: Tests fail with “Cannot find module `@/lib/…`”.
**Cause**: Missing `vite-tsconfig-paths` in `vitest.config.ts`.
**Solution**: Add the plugin as specified in `.cursor/skills/testing/SKILL.md`.

### Unit tests try to open real D1

**Problem**: `getCloudflareContext` throws or tests hang under jsdom.
**Cause**: Service imported without mocking the Cloudflare/db boundary.
**Solution**: `vi.mock("@opennextjs/cloudflare")` or mock `src/lib/db.ts`; never apply migrations or bind real D1 in Vitest.

### Remote D1 does not exist yet

**Problem**: `wrangler.jsonc` uses `database_id` `local-dev-quizmakerapp-db`, not a Cloudflare UUID.
**Cause**: `wrangler d1 create` was skipped so the Cloudflare account was not mutated during Phase 1.
**Solution**: When ready, run `npx wrangler d1 create quizmakerapp-db`, put the returned UUID in `database_id`, then `npm run cf-typegen`. Apply migrations remotely only when the user explicitly asks.

---

## Notes for AI Agents

1. Read Overview and Hypothesis first; this sprint is identity only.
2. Honor Scope. Do not build MCQ CRUD, social login, JWTs, cookies, or session middleware.
3. User asked for HTTP POST and client hashing before POST — do not replace those with Server Actions or plaintext password bodies.
4. Propose Zod (and any other library) before adding it. Prefer Web Crypto over bcrypt.
5. Never apply D1 migrations remotely. Never deploy unless the user asks.
6. Update phase status, Technical Implementation Details, acceptance checkboxes, and this troubleshooting section as code lands.
7. Cite code as `filepath:line-number`.
8. Keep AGENTS.md in sync if the project description or stack changes (D1, Zod, Vitest) after implementation — only when those changes are real.
9. **TDD is mandatory.** At the start of each phase, write the tests in that phase’s testing plan and confirm they fail. Then implement until `npm run test` is green. Do not implement a phase’s production code first. Follow `.cursor/skills/testing/SKILL.md`.
10. Vitest is approved for this sprint. Still ask before adding Zod or any other non-test dependency. Do not add `@cloudflare/vitest-pool-workers` unless the user agrees.

---

## Current Status

**Last Updated**: 2026-08-25
**Current Phase**: Phase 1 - Database
**Status**: COMPLETED (paused for review)
**Next Steps**: Review Phase 1 on `feature/register-login-logout`. After go-ahead, start Phase 2 (user service) red → green on the same branch. Remote `wrangler d1 create` was not run; replace `database_id` in `wrangler.jsonc` with the real UUID when a Cloudflare D1 is provisioned.
