Date created: 2026-08-26
Date last modified: 2026-08-26

# Register, Login, Logout - Technical PRD

## Overview/Problem

Quiz Maker will eventually be a shared bank of multiple-choice questions that several teachers build together. There is no multi-user identity yet: anyone who opens the app is anonymous, and there is no way to tell teachers apart when they later author or share questions. This phase solves that by giving each teacher a stored account they can register, log in with, and log out of. MCQ authoring is deferred; after a successful register or login the teacher lands on a stub MCQ page only.

---

## Hypothesis

We believe that shipping register, login, and logout against a persisted user table will establish the identity layer teachers need before any shared question bank can exist.

---

## Scope

### In Scope

- A D1 `users` table via a numbered migration (primary key, first name, last name, username, email, password hash; username and email may be the same value for one user).
- Passwords stored hashed, never plaintext. The client hashes the password before it is sent. Register and login both submit that hash over HTTP POST. The server compares the submitted hash to the stored hash.
- A user service with create, update, and delete. Register and login perform all user reads and writes through this service.
- HTTP endpoints for register, login, and logout.
- Register and login pages, a logout action, and a stub MCQ page that successful register or login navigates to.

### Out of Scope

- Social login
- Tokens
- Sessions, cookies, or other session management
- MCQ authoring, question storage, sharing, or any real quiz features on the stub page
- Password reset, email verification, or account recovery
- Role-based access control

### Cut

- Server-side password hashing libraries (bcrypt, Argon2, Better Auth, etc.) — this phase uses client-side hashing plus server-side hash comparison, as specified; no auth SDK is installed.
- Session cookies or JWT after login — identity is established for navigation only; there is no authenticated session to persist.
- Fetching a per-user salt before login so the client can salt the hash — that would add a lookup round-trip and is not in this phase. Hashing on the client is deterministic for a given password. The existing `password_salt` column is still populated at create time (see Database Schema) so the NOT NULL migration stays valid; it is not used in the compare path this sprint.

---

## Technical Requirements

### Database Schema

D1 is bound as `DB` in `wrangler.jsonc`. Schema changes go through Wrangler migrations under `migrations/`. Apply locally only (`npx wrangler d1 migrations apply quizmakerapp-db --local`). Do not apply remotely.

The initial migration already exists at `migrations/0001_create_users.sql`. That file is the schema for this phase. Do not add a second users-table migration unless the schema must change.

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

Column notes:

- `id` is the primary key (D1 TEXT UUID-style default).
- `username` and `email` are each unique. They may hold the same string for one row (a teacher may use their email as their username). They must not collide with another row’s username or email.
- `password_hash` stores the hash the client submitted. Never store the plaintext password.
- `password_salt` is required by this migration. Generate a random salt on the server at create time and persist it. Do not use it for login comparison in this phase.
- `created_at` / `updated_at` are server-managed.

### API Endpoints

Use App Router route handlers under `src/app/api/` (HTTP POST as specified). Do not introduce tokens, Set-Cookie, or session stores. Validate request bodies with a schema before calling the user service (Zod is the project convention; propose adding it before implementing if it is not already a dependency).

All mutating D1 access goes through the user service. Handlers must not run SQL themselves.

#### POST /api/register

**Request Body:**

```json
{
  "firstName": "Ada",
  "lastName": "Lovelace",
  "username": "ada@school.edu",
  "email": "ada@school.edu",
  "passwordHash": "<client-computed-hash>"
}
```

`username` may equal `email`. `passwordHash` is the hash computed on the client; the server must not receive a plaintext password field.

**Response:**

- Success (201): `{ "id": "<user-id>", "firstName": "...", "lastName": "...", "username": "...", "email": "..." }` — never return `passwordHash` or `passwordSalt`.
- Error (400): validation failure (missing fields, invalid email shape, empty hash).
- Error (409): username or email already taken.
- Error (500): unexpected server or database error.

On success the client navigates to the stub MCQ page. There is no session to create.

#### POST /api/login

**Request Body:**

```json
{
  "identifier": "ada@school.edu",
  "passwordHash": "<client-computed-hash>"
}
```

`identifier` is username or email. Lookup is a user-service read. Compare the submitted `passwordHash` to the stored `password_hash` (constant-time string compare). Do not re-hash on the server in this phase.

**Response:**

- Success (200): same public user object as register (no password fields).
- Error (400): validation failure.
- Error (401): no matching user, or hash does not match. Use the same message for both cases so the client cannot distinguish “unknown user” from “wrong password”.
- Error (500): unexpected server or database error.

On success the client navigates to the stub MCQ page. There is no session to create.

#### POST /api/logout

**Request Body:** none (empty object allowed).

**Response:**

- Success (200): `{ "ok": true }`.

Because this phase has no sessions, cookies, or tokens, logout does not revoke server-side state. The handler exists so the UI has a single HTTP action; the client then navigates to the login page.

### User Interface Requirements

Use existing shadcn/ui pieces (`button`, `card`, `field`, `input`, `label`) and theme tokens. Forms are client-side where hashing and POST are required (`'use client'` only on the form components).

#### Home (`/`)

- Entry point. Redirects to `/login`. Register stays reachable from the "Register" link on the login page.
- Do not leave the default Next.js starter as the long-term home.

#### Register (`/register`)

- Fields: first name, last name, username, email, password (password input type; never show the computed hash in the UI).
- Username and email may be identical; do not reject that case client-side.
- On submit: hash the password in the browser (Web Crypto `SHA-256`, hex-encode the digest), POST `{ firstName, lastName, username, email, passwordHash }` to `/api/register`, then navigate to `/mcq` on 201.
- Show field and form errors from 400/409 responses. Do not navigate on failure.

#### Login (`/login`)

- Fields: identifier (username or email), password.
- On submit: hash the password the same way as register, POST `{ identifier, passwordHash }` to `/api/login`, then navigate to `/mcq` on 200.
- Show a generic error on 401. Do not reveal whether the identifier existed.

#### Stub MCQ page (`/mcq`)

- Placeholder only. Copy should make clear that question authoring is not built yet.
- Include a logout control that POST `/api/logout` then navigates to `/login`.
- No question CRUD, no D1 reads for questions.

#### Logout

- Available from the stub MCQ page (and later from a shared header if one is added). No confirmation dialog required.

---

## Implementation Phases

**Process:** Implement one phase, stop, and wait for review before starting the next. Do not implement later phases in the same pass.

### Phase 1: User table migration - COMPLETED

**Objective**: Persist teachers in D1 with the columns this identity layer needs.

**Tasks**:

1. Add `migrations/0001_create_users.sql` with the schema above.
2. Bind D1 as `DB` in `wrangler.jsonc` (already present).
3. Cover the migration SQL and the `DB` binding with a unit test.

**Deliverables**:

- `migrations/0001_create_users.sql`
- `src/lib/users-schema.test.ts`
- Local-only apply remains a human step; do not apply `--remote`.

**Test plan** (Vitest; already green):

- [x] Migration SQL creates `users` with `id` primary key, `first_name`, `last_name`, unique `username`, unique `email`, `password_hash`, `password_salt`, `created_at`, `updated_at` (`src/lib/users-schema.test.ts`).
- [x] `wrangler.jsonc` defines a D1 binding named `DB`.

Done when those tests pass (they already do) and the migration file matches the schema in this PRD.

### Phase 2: User service - COMPLETED

**Objective**: Centralize user create, update, delete, and the reads register/login need.

**Tasks**:

1. Add `src/lib/services/users.ts` (or equivalent under `src/lib/`) that receives a D1 binding and never runs from client components.
2. Implement `create`, `update`, and `delete`.
3. Implement the lookups register and login need (by username, by email, by identifier).
4. Use prepared statements with numbered placeholders (`?1`, `?2`). Read rows from `all().results`, not `first()`.
5. Unit-test the service with a mocked D1 binding. Do not hit a real database in Vitest.

**Deliverables**:

- User service module
- Colocated `*.test.ts` covering create, update, delete, duplicate username/email, and lookup misses

**Test plan** (Vitest; write tests first, then the service):

- [x] `create` persists first name, last name, username, email, and the submitted password hash — not plaintext — and generates a non-empty `password_salt`.
- [x] `create` allows username and email to be the same value.
- [x] `create` rejects a duplicate username and a duplicate email (distinct error the handlers can map to 409).
- [x] `update` changes provided fields and fails when the user id does not exist.
- [x] `delete` removes the user and fails when the user id does not exist.
- [x] Lookups by username, email, and identifier (username or email) return the row; misses return null.
- [x] Prepared statements use numbered placeholders (`?1`, `?2`, …). Mock D1; do not call a real database.

Done when this list is green and create/update/delete plus lookups exist.

### Phase 3: HTTP endpoints - COMPLETED

**Objective**: Register, login, and logout over HTTP POST.

**Tasks**:

1. `src/app/api/register/route.ts` — validate, call user service create, return 201 or 409/400/500.
2. `src/app/api/login/route.ts` — validate, user service read, compare hashes, return 200 or 401/400/500.
3. `src/app/api/logout/route.ts` — return 200 with no session side effects.
4. Never return password hash or salt in JSON.

**Deliverables**:

- Three route handlers
- Tests for validation, duplicate register, failed login, and logout success (mock the user service)

**Test plan** (Vitest; write tests first, mock the user service, then the handlers):

- [x] `POST /api/register` returns 201 with a public user (no `passwordHash` / `passwordSalt`) and calls user-service create.
- [x] `POST /api/register` allows username equal to email.
- [x] `POST /api/register` returns 400 for missing fields, invalid email, or empty hash.
- [x] `POST /api/register` returns 409 when the service reports a duplicate username or email.
- [x] `POST /api/register` returns 500 on unexpected service errors.
- [x] `POST /api/login` returns 200 and a public user when identifier matches and hashes are equal.
- [x] `POST /api/login` returns 401 with the same generic message for unknown identifier and wrong hash.
- [x] `POST /api/login` returns 400 for invalid bodies.
- [x] `POST /api/logout` returns 200 `{ "ok": true }` and does not set cookies or tokens.

Done when this list is green and the three route handlers exist.

### Phase 4: Client hashing, pages, stub MCQ - COMPLETED

**Objective**: Teachers can register and log in from the UI and land on a stub MCQ page; logout returns them to login.

**Tasks**:

1. Shared client hash helper (Web Crypto SHA-256 → hex) used by both forms.
2. Register page and form.
3. Login page and form.
4. Stub `/mcq` page with logout.
5. Wire home links to register and login.

**Deliverables**:

- `/register`, `/login`, `/mcq`
- Hash helper with a unit test for a known input/output pair
- Component tests for submit-and-error paths where Testing Library can render the client forms

**Test plan** (Vitest; write tests first, then UI/helpers):

- [x] SHA-256 hex helper: known plaintext produces the known digest (and does not return the plaintext).
- [x] Register form: hashing then POST to `/api/register`; on 201, navigate to `/mcq`; username may match email.
- [x] Register form: 400/409 responses stay on the page and show an error; no navigation.
- [x] Login form: hashing then POST to `/api/login`; on 200, navigate to `/mcq`.
- [x] Login form: 401 shows a generic error and does not navigate.
- [x] Logout control: POST `/api/logout` then navigate to `/login`.
- [x] Home exposes register and login links. Stub MCQ copy states authoring is not built yet.

Done when this list is green and `/register`, `/login`, and `/mcq` exist.

### Phase 5: Verify - COMPLETED

**Objective**: Lint, unit tests, and production build pass before calling the phase done.

**Tasks**:

1. `npm run test`
2. `npm run lint`
3. `npm run build`
4. Exercise register → stub MCQ → logout → login → stub MCQ in the browser (or `npm run preview` when Workers runtime behavior matters).

**Deliverables**:

- Reported command results (not inspection-only)

**Test plan** (commands + browser, not new Vitest cases):

- [x] `npm run test` — 27 tests passed (10 files).
- [x] `npm run lint` — exit code 0.
- [x] `npm run build` — succeeded; routes `/`, `/register`, `/login`, `/mcq`, and the three API handlers.
- [x] Live HTTP against `npm run dev`: register 201, duplicate 409, login 200, wrong hash 401, logout 200. Form navigation to `/mcq` is covered by Vitest. In-IDE browser automation was unavailable in this session.

Done when those four checks are reported with actual results.

---

## Technical Implementation Details

### Key Files

- `migrations/0001_create_users.sql` — `users` table definition.
- `src/lib/users-schema.test.ts` — migration and D1 binding assertions.
- `src/lib/db.ts` — `getCloudflareContext({ async: true })` → `env.DB`.
- `src/lib/http.ts` — JSON error helper and request validation (no Zod in this sprint).
- `src/lib/services/users.ts` — create, update, delete, lookups, hash compare.
- `src/lib/services/users.test.ts` — mocked D1 coverage for the service.
- `src/lib/password-hash.ts` — client-safe SHA-256 hex helper.
- `src/app/api/register/route.ts` — register handler.
- `src/app/api/login/route.ts` — login handler.
- `src/app/api/logout/route.ts` — logout handler.
- `src/components/auth/register-form.tsx` — register client form.
- `src/components/auth/login-form.tsx` — login client form.
- `src/components/auth/logout-button.tsx` — logout control.
- `src/components/auth/home-cta.tsx` — home register/login links.
- `src/components/auth/mcq-stub.tsx` — stub MCQ copy plus logout.
- `src/app/register/page.tsx` — register page.
- `src/app/login/page.tsx` — login page.
- `src/app/mcq/page.tsx` — stub MCQ page.
- `wrangler.jsonc` — `DB` binding.

### Implementation Patterns

```typescript
// Client: hash before POST. Same helper for register and login.
const digest = await crypto.subtle.digest(
  "SHA-256",
  new TextEncoder().encode(plaintextPassword),
);
const passwordHash = Array.from(new Uint8Array(digest))
  .map((b) => b.toString(16).padStart(2, "0"))
  .join("");
```

```typescript
// Server: user service owns SQL. Numbered placeholders. Public fields only.
await db
  .prepare(
    `INSERT INTO users (id, first_name, last_name, username, email, password_hash, password_salt)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
  )
  .bind(id, firstName, lastName, username, email, passwordHash, passwordSalt)
  .run();
```

### Important Notes

- `npm run dev` runs on Node. D1 and Workers-only behavior need `npm run preview`.
- Do not import `src/lib/services/users.ts` (or any module that calls `getCloudflareContext` / `env.DB`) into a `'use client'` file.
- Ask before adding a dependency. Validation is hand-written in `src/lib/http.ts` so Zod was not added.
- Do not deploy. Do not apply migrations with `--remote`.
- Update this PRD as phases complete: status markers, file paths, troubleshooting.

---

## Acceptance Criteria

- [x] A teacher can register with first name, last name, username, email, and password, and is taken to `/mcq`.
- [x] Username and email may be the same value on a successful register.
- [x] Duplicate username or duplicate email is rejected (409); the original row is unchanged.
- [x] The plaintext password is never written to D1 and never returned in an API body.
- [x] Register and login POST a client-computed hash; the server stores and compares that hash.
- [x] A teacher can log in with username or email plus password and is taken to `/mcq`.
- [x] Wrong password or unknown identifier returns 401 with a generic error; `/mcq` is not shown.
- [x] Logout from `/mcq` calls `POST /api/logout` and returns the teacher to `/login`.
- [x] `/mcq` is a placeholder with no MCQ authoring.
- [x] User service exposes create, update, and delete; register and login use it for reads and writes.
- [x] No social login, tokens, or session/cookie management is introduced.
- [x] `npm run test`, `npm run lint`, and `npm run build` succeed.

---

## Success Metrics

| Metric | Target | How Measured |
|--------|--------|--------------|
| Register happy path | Completes and lands on `/mcq` | Manual or browser check of POST 201 + navigation |
| Login happy path | Completes and lands on `/mcq` | Manual or browser check of POST 200 + navigation |
| Duplicate identity | Rejected, no second row | Unique constraints + 409 on register |
| Password confidentiality | No plaintext in DB or JSON | Inspect API responses and D1 rows in local DB only |

This phase is an identity foundation, not a growth experiment. The table above is enough to know the layer works before MCQ work starts.

---

## Dependencies

### External Dependencies

- Cloudflare D1 (`DB`) — user persistence
- Web Crypto (`crypto.subtle`) — client (and optional server) SHA-256
- Next.js App Router route handlers — HTTP POST endpoints

### Internal Dependencies

- `getCloudflareContext()` from `@opennextjs/cloudflare` — server access to `env.DB`
- User service in `src/lib/` — all user SQL
- shadcn/ui field/input/button/card — register and login forms

### Proposed (ask before adding)

- Zod — not added this sprint; handlers validate in `src/lib/http.ts`.

No auth SDK, session library, or password-hashing npm package in this phase.

---

## Risks and Mitigation

### Technical Risks

- **Risk**: Client-side hashing means the hash is the credential on the wire; anyone who intercepts it can replay login.
- **Mitigation**: Accept for this teaching sprint. HTTPS in production; do not add tokens/sessions here. A later PRD can replace this with server-side hashing and real sessions.

- **Risk**: `password_salt` is NOT NULL but unused in compare, so create paths that omit it will fail.
- **Mitigation**: Always generate and bind a salt in user-service create.

- **Risk**: Vitest cannot call real D1 via `getCloudflareContext`.
- **Mitigation**: Mock D1 (or mock the user service at the handler boundary) per the testing skill. Use `npm run preview` for runtime-sensitive checks.

- **Risk**: Unique username/email races produce a D1 constraint error instead of a clean 409.
- **Mitigation**: Map unique-constraint failures to 409 in the register handler.

### User Experience Risks

- **Risk**: Teachers expect to stay logged in after a refresh; there is no session.
- **Mitigation**: Stub `/mcq` copy can stay silent on “session”; do not imply a durable login. Refresh after logout is already unauthenticated by design.

- **Risk**: Identical 401 messages feel unhelpful.
- **Mitigation**: Keep them generic on purpose (account enumeration). Surface validation errors only for malformed input.

---

## Troubleshooting Guide

Populate this section when bugs are found and fixed during implementation.

### Unique constraint on register

**Problem**: Register returns 500 instead of 409 when username or email is taken.
**Cause**: D1 unique violation not mapped in the handler.
**Solution**: Catch the constraint error in the register path and return 409.
**Code Reference**: `src/app/api/register/route.ts:40` (maps `DuplicateUserError` to 409). `src/lib/services/users.ts` also throws `DuplicateUserError` before insert when username or email already exists.

### Client cannot hash

**Problem**: Submit fails in an environment without `crypto.subtle`.
**Cause**: Insecure context or missing Web Crypto.
**Solution**: Require a secure context (localhost or HTTPS). Do not polyfill with a new dependency unless agreed.

---

## Notes for AI Agents

When working with this PRD:

1. Start by reading Overview and Hypothesis for intent.
2. Honor Scope (In / Out / Cut). Do not add social login, tokens, sessions, cookies, or MCQ authoring.
3. Treat this file as the source of truth for the current sprint, as stated in `AGENTS.md`.
4. Update phase status markers as work progresses. Stop after the current phase. Do not start the next phase until the human says to proceed.
5. Add paths and patterns under Technical Implementation Details as code is written.
6. Mark acceptance criteria when the behavior works, not when files merely exist.
7. Add troubleshooting entries when bugs are found and fixed.
8. Cite code as `filepath:line-number`.
9. Ask before adding dependencies. Do not deploy. Do not apply D1 migrations remotely.
10. Register and login must go through the user service. Route handlers must not embed SQL.
11. Hash on the client; POST the hash; store and compare that hash. Do not persist plaintext passwords.

---

## Current Status

**Last Updated**: 2026-08-26
**Current Phase**: Phase 5 - Verify
**Status**: COMPLETED
**Next Steps**: Next sprint adds real MCQ features on `/mcq`. Optional later: Zod, server-side hashing, and real sessions.
