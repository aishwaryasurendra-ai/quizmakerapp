Date created: 2026-08-31
Date last modified: 2026-08-31

# Multiple-Choice Question CRUD - Technical PRD

## Overview/Problem

The previous phase gave teachers an identity: they can register, log in, and log out, and a successful login lands them on `/mcq`. That page is a stub that says authoring is not built yet, so a teacher who signs in can do nothing. There is no way to record a question, correct a typo in one, or remove a question that is no longer used. This phase replaces the stub with a working question bank: a table of every multiple-choice question, and pages to create, edit, preview, and delete them.

---

## Hypothesis

We believe that giving teachers a table of MCQs with create, edit, preview, and delete will turn the stub `/mcq` page into a usable question bank, which is the prerequisite for assembling quizzes in a later phase.

---

## Scope

### In Scope

- Three D1 tables via a numbered migration: `mcqs`, `choices`, and `attempts`.
- An MCQ service in `src/lib/services/` owning all SQL for `mcqs` and `choices`: list, get by id, create, update, delete.
- HTTP endpoints for listing, creating, reading, updating, and deleting MCQs. Each MCQ is read and written together with its four choices as one object.
- `/mcq` rebuilt as a shadcn `Table` listing every MCQ with name, question, and an actions column.
- An actions column using a three-dot vertical ellipsis `DropdownMenu` with Edit, Preview, and Delete.
- A Preview dialog showing the name, the question, its four choices, and which one is correct.
- A Delete confirmation before the row is removed.
- A "Create" button above the table that navigates to a dedicated create page.
- A combined create/edit page with Save and Cancel.
- An empty state when no MCQs exist yet.
- A small client-side store for the signed-in user id, written at register/login and cleared at logout, so `created_by_user_id` can be sent when an MCQ is created.
- A quiz-attempt flow so a signed-in user who did **not** author an MCQ can preview it, pick an answer, get immediate feedback on a wrong choice, and submit a correct one into the existing `attempts` table. Specified as Phase 7; not part of Phases 1–6.

### Out of Scope

- **A results or history view.** Attempts are recorded; there is no page that lists a user's past attempts or a score.
- Quizzes: grouping MCQs into a quiz, ordering, or assigning them.
- Question types other than multiple choice (true/false, short answer, matching).
- Enforcing ownership: filtering to "my questions", or blocking edits and deletes by a different teacher. The author is recorded, not enforced.
- A student model. `attempts.user_id` points at `users`, which today means teachers.
- Search, sort, pagination, or filtering of the table.
- Tags, categories, difficulty levels, or standards alignment.
- Images, rich text, or LaTeX in question or choice bodies.
- Bulk import or export.
- AI-assisted question generation.
- Soft delete, trash, undo, or revision history.

### Cut

- **Server-derived authorship** — the natural way to fill `created_by_user_id` is from the session, but the previous phase deliberately shipped no sessions, cookies, or tokens. Adding real sessions here would swallow the phase. Instead the client sends the user id it received at login, and the server stores it without being able to verify it. Recorded as a known limitation rather than pretended away.
- **A variable number of choices (2–6)** — considered when choices became rows, but the count stays fixed at four (A–D). It matches the form teachers use and keeps validation simple. Nothing in the schema hard-codes four, so relaxing it later is a validation change, not a migration.
- **Pagination** — a single teacher's bank will not exceed a few hundred rows in this teaching project. Adding it now would be unused complexity.
- **Optimistic UI updates on delete** — the list refetches after a successful delete instead. Simpler, and correctness matters more than perceived speed at this size.

### Revisions to this PRD

- **2026-08-31 (first revision) — record shape.** The original draft had `title` plus an optional `description`. `title` became `name` (a short label) and `description` became `question` (the text a student reads), and `created_by_user_id` was added. `question` is `NOT NULL`, where `description` had been nullable, because an MCQ with no question body is not a valid record.
- **2026-08-31 (second revision) — three tables.** The single `questions` table became three: `mcqs`, `choices`, and `attempts`. Choices moved out of the MCQ row into their own table, one row per choice, and the correct answer moved with them as `choices.is_correct`. The `questions` table, its `choice_a`–`choice_d` columns, and its `correct_choice` column no longer exist. The table was also renamed from `questions` to `mcqs`.
- **`attempts` is schema-only through Phase 6.** The table exists so the shape is settled and the foreign keys are in place. Phase 7 is the first code that writes to it. See "Quiz Attempt Workflow".
- **2026-08-31 (third revision) — quiz attempts.** Preview is no longer read-only for every visitor. The author still sees the existing read-only preview that marks the correct choice. Any other signed-in user opening Preview enters an attempt: they pick a choice, see `Incorrect answer` if it is wrong, and may Submit only once the selected choice is correct. Cancel writes nothing. Submit writes one `attempts` row. No results view.
- **2026-09-02 (fourth revision) — author can attempt.** The creator of an MCQ uses the same Preview attempt flow as everyone else: selectable choices, `Incorrect Answer` on a wrong pick, `Correct Answer` on the right pick. The read-only Correct badge is gone. Submit still writes an `attempts` row only for a correct choice. The API 400 copy remains `Incorrect answer`.
- Migration `0002` was edited in place across both revisions rather than superseded, because it was one sprint old, applied only to the local database, and never deployed.

---

## Technical Requirements

### Database Schema

D1 is bound as `DB` in `wrangler.jsonc`. Schema changes go through Wrangler migrations under `migrations/`. Apply locally only (`npx wrangler d1 migrations apply quizmakerapp-db --local`). Do not apply remotely.

`migrations/0001_create_users.sql` already exists and is untouched by this phase.

```sql
-- migrations/0002_create_mcq_tables.sql

CREATE TABLE mcqs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  name TEXT NOT NULL,
  question TEXT NOT NULL,
  created_by_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE choices (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  mcq_id TEXT NOT NULL REFERENCES mcqs (id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (label IN ('A', 'B', 'C', 'D')),
  body TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0, 1)),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (mcq_id, label)
);

CREATE TABLE attempts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  mcq_id TEXT NOT NULL REFERENCES mcqs (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  choice_id TEXT NOT NULL REFERENCES choices (id) ON DELETE CASCADE,
  is_correct INTEGER NOT NULL CHECK (is_correct IN (0, 1)),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_mcqs_created_at ON mcqs (created_at);
CREATE INDEX idx_mcqs_created_by_user_id ON mcqs (created_by_user_id);
CREATE INDEX idx_choices_mcq_id ON choices (mcq_id);
CREATE UNIQUE INDEX idx_choices_one_correct_per_mcq ON choices (mcq_id) WHERE is_correct = 1;
CREATE INDEX idx_attempts_mcq_id ON attempts (mcq_id);
CREATE INDEX idx_attempts_user_id ON attempts (user_id);
```

#### `mcqs`

- `id` is the primary key, using the same TEXT UUID-style default as `users`.
- `name` is a short label for the record, shown in the first table column. Required.
- `question` is the question text a student would read. Required.
- `created_by_user_id` references `users(id)`. The foreign key guarantees the id belongs to a real user; it does **not** guarantee that user made the request, because there is no session. See Risks.
- `ON DELETE RESTRICT` means deleting a user who authored MCQs fails while those MCQs exist. Deliberate: a shared bank should not lose questions because an account was removed. It changes the behavior of `deleteUser` from the previous phase; see Risks.
- `created_at` and `created_by_user_id` are write-once. An edit never changes them.

#### `choices`

- One row per option. Four rows per MCQ, labelled `A` through `D`. The count is enforced in validation, not in the schema.
- `body` holds the option text. It is named `body` rather than `text` because `text` reads as the column type in a `CREATE TABLE` and makes queries confusing.
- `is_correct` is a 0/1 integer; SQLite has no boolean type. The CHECK keeps it to those two values.
- `UNIQUE (mcq_id, label)` means an MCQ cannot have two option Bs.
- `idx_choices_one_correct_per_mcq` is a **partial** unique index over `mcq_id` where `is_correct = 1`. It enforces *at most* one correct answer per MCQ. "Exactly one" cannot be expressed declaratively in SQLite, so validation enforces the "at least one" half.
- `ON DELETE CASCADE` from `mcqs`: deleting an MCQ removes its choices.

#### `attempts`

- One row per question answered: who answered, which MCQ, which choice they picked, and whether it was right.
- `is_correct` is stored on the attempt rather than derived by joining to `choices`. A teacher can later fix which choice is correct, and that must not silently rewrite history. The attempt records what was true when it was made.
- No unique constraint on `(user_id, mcq_id)`: a user may attempt the same MCQ many times, and the history is the point.
- `user_id` uses `ON DELETE RESTRICT` for the same reason as `mcqs`; `mcq_id` and `choice_id` cascade, so deleting an MCQ removes its attempts along with its choices.
- Nothing writes to this table in Phases 1–6. Phase 7 is the first writer. The shape and foreign keys are already settled; Phase 7 does not need a new migration.

#### Choice identity and attempt history

Because `attempts.choice_id` points at a choice row, editing an MCQ must **update its existing choice rows in place**, matching on `label`. It must not delete the four rows and insert four new ones — that would cascade the MCQ's attempt history into oblivion. This is a service-level obligation with a test in Phase 2, not something the schema can enforce.

### API Endpoints

App Router route handlers under `src/app/api/mcqs/`. All SQL lives in the MCQ service; handlers validate input, call the service, and map errors to status codes. Validation is hand-written in `src/lib/http.ts` following the existing convention (Zod is still not a dependency).

An MCQ is always read and written together with its choices. There is no separate choices endpoint.

The public MCQ object returned by every endpoint:

```json
{
  "id": "…",
  "name": "Inner planets — order from the Sun",
  "question": "Which planet is closest to the Sun?",
  "createdByUserId": "…",
  "createdAt": "…",
  "updatedAt": "…",
  "choices": [
    { "id": "…", "label": "A", "body": "Mercury", "isCorrect": true },
    { "id": "…", "label": "B", "body": "Venus", "isCorrect": false },
    { "id": "…", "label": "C", "body": "Earth", "isCorrect": false },
    { "id": "…", "label": "D", "body": "Mars", "isCorrect": false }
  ]
}
```

`choices` is always ordered by label.

#### Shared validation rules

Applied to both create and update:

- `name` and `question` are present and non-blank.
- `choices` has exactly four entries.
- Labels are exactly `A`, `B`, `C`, `D`, each once.
- Every `body` is present and non-blank.
- Exactly one choice has `isCorrect: true`.

Any failure is a 400.

#### GET /api/mcqs

**Request Body:** none.

**Response:**

- Success (200): `{ "mcqs": [ <mcq>, … ] }`, newest first, each with its choices. An empty bank returns `{ "mcqs": [] }`, not a 404.
- Error (500): unexpected server or database error.

#### POST /api/mcqs

**Request Body:**

```json
{
  "name": "Inner planets — order from the Sun",
  "question": "Which planet is closest to the Sun?",
  "createdByUserId": "…",
  "choices": [
    { "label": "A", "body": "Mercury", "isCorrect": true },
    { "label": "B", "body": "Venus", "isCorrect": false },
    { "label": "C", "body": "Earth", "isCorrect": false },
    { "label": "D", "body": "Mars", "isCorrect": false }
  ]
}
```

`createdByUserId` is the id the client received from `/api/register` or `/api/login` and stored locally.

**Response:**

- Success (201): the created MCQ object, choices included, each with its generated id.
- Error (400): any shared validation failure, a missing `createdByUserId`, or a `createdByUserId` that matches no user.
- Error (500): unexpected server or database error.

The MCQ row and its four choice rows are written atomically. A failure part-way leaves no MCQ behind.

#### GET /api/mcqs/[id]

**Response:**

- Success (200): the MCQ object with its choices.
- Error (404): no MCQ with that id.
- Error (500): unexpected server or database error.

#### PUT /api/mcqs/[id]

**Request Body:** `name`, `question`, and `choices` (four entries, same shape as POST; `id` on a choice is ignored).

`createdByUserId` is **not** accepted. Authorship is set once, at creation.

**Response:**

- Success (200): the updated MCQ, with a refreshed `updatedAt`, the original `createdByUserId` and `createdAt`, and choices whose ids are unchanged from before the edit.
- Error (400): any shared validation failure.
- Error (404): no MCQ with that id.
- Error (500): unexpected server or database error.

#### DELETE /api/mcqs/[id]

**Request Body:** none.

**Response:**

- Success (200): `{ "ok": true }`. The MCQ's choices and attempts go with it, by cascade.
- Error (404): no MCQ with that id.
- Error (500): unexpected server or database error.

Any signed-in teacher may edit or delete any MCQ. Ownership is recorded, not enforced.

### User Interface Requirements

Use existing shadcn/ui pieces (`button`, `card`, `dialog`, `field`, `input`, `label`, `table`) plus `dropdown-menu`, which must be added with `npx shadcn@latest add @shadcn/dropdown-menu`. Use theme tokens; do not hard-code colors. Mark only the interactive pieces `'use client'`.

#### Signed-in user id (client store)

- `/api/register` and `/api/login` already return the public user object. The forms currently discard it.
- Add a tiny client module that stores `user.id` on a successful register or login, reads it back, and clears it on logout.
- This is a convenience store for filling `createdByUserId`, not a session and not a security boundary. Anyone can edit it in devtools.
- If the id is absent when a teacher tries to create an MCQ, send them to `/login` rather than posting without it.

#### MCQ list (`/mcq`)

Replaces the stub.

- Page header with the title "Questions", a "Create" button on the right, and the existing logout control.
- "Create" navigates to `/mcq/new`.
- A `Table` with columns: **Name**, **Question**, **Actions**.
  - Long question text is truncated in the cell; the full text is visible in Preview.
  - Actions is a three-dot vertical ellipsis (`MoreVertical` from Lucide) opening a `DropdownMenu`. The trigger has an accessible name so it can be found by role and name in tests and by screen readers.
  - Menu items: **Edit**, **Preview**, **Delete**.
- **Edit** navigates to `/mcq/[id]/edit`.
- **Preview** opens a `Dialog`. Any signed-in user, including the author, enters the attempt flow in "Quiz Attempt Workflow". Choices are selectable, the Correct badge is hidden, Submit and Cancel are shown. A wrong pick shows `Incorrect Answer`. A right pick shows `Correct Answer`. Submit is enabled only when the pick is correct.
- **Delete** opens a confirmation `Dialog` naming the MCQ and warning that its choices go with it. Confirming sends `DELETE /api/mcqs/[id]` and then refreshes the list. Cancelling closes the dialog and deletes nothing.
- Empty state: when there are no MCQs, show explanatory copy and a "Create" call to action instead of an empty table body.
- Load failures show an error message rather than an empty table pretending the bank is empty.

#### Create MCQ (`/mcq/new`)

- Heading: "Create question".
- Fields: name (required), question (required, multi-line), four choice bodies labelled A–D (all required), and a single correct-answer selector over A–D (required).
- The correct-answer selector is what sets `isCorrect` on one choice. The form never lets a teacher mark two.
- `createdByUserId` is read from the client store and sent with the request. It is not a form field and is never shown.
- **Save** posts to `POST /api/mcqs`; on 201, navigate to `/mcq`.
- **Cancel** navigates back to `/mcq` without saving.
- Validation errors from a 400, and any 500, are shown on the page. Do not navigate on failure.
- Client-side validation mirrors the shared rules so the common case does not need a round trip.

#### Edit MCQ (`/mcq/[id]/edit`)

- Heading: "Edit question".
- Same visible fields as create, pre-populated from `GET /api/mcqs/[id]`, with the correct-answer selector set from whichever choice has `isCorrect`.
- **Save** sends `PUT /api/mcqs/[id]`; on 200, navigate to `/mcq`.
- **Cancel** navigates to `/mcq` and discards changes.
- A 404 on load shows a "question not found" message with a link back to `/mcq`.

#### Logout

- Stays available from `/mcq`. It now also clears the stored user id before navigating to `/login`.

### Quiz Attempt Workflow

This is the increment that first writes to `attempts`. It does not change the three-table schema. Implement it as Phase 7, after Phase 6 has verified CRUD. Do not start it in the same pass as a CRUD phase.

**Hypothesis for this increment:** We believe that letting a signed-in user attempt someone else's MCQ from Preview, with immediate feedback on a wrong pick and a Submit that only records a correct choice, will turn the shared bank into something a second teacher can actually practise against.

#### User journey

**01 — Login and access the bank**

1. Authenticate with existing login credentials (`POST /api/login`). The returned `user.id` is stored by `src/lib/current-user.ts`.
2. Navigate to `/mcq`. The table lists every MCQ, including ones created by other users. Ownership is still recorded, not used to hide rows.
3. Choose a question to attempt. The row's actions trigger is named `Actions for {name}`.

**02 — Preview the question**

1. Open the three-dot actions menu.
2. Choose **Preview**.
3. The dialog shows the name, the full question, and the four labelled choice bodies.
4. This is an attempt for every signed-in user, including the author: choices are clickable, the Correct badge is not shown, and Submit / Cancel are visible.
5. If no user id is stored, send the user to `/login` rather than opening an attempt. Do not POST.

**03 — Select or change the answer**

1. The user clicks a choice. Only one choice can be selected at a time.
2. If that choice is not the correct one, show an error with the exact text `Incorrect Answer` (use `role="alert"`). Submit stays disabled. No request is sent. Changing to another wrong choice keeps the same message.
3. If that choice is the correct one, show `Correct Answer` (use `role="status"`) and enable Submit.
4. The user may change their selection as many times as they want before Submit or Cancel. Immediate feedback is client-side only; it does not write `attempts`.

**04 — Submit or Cancel**

1. **Submit** is enabled only when the selected choice is the correct one. It sends `POST /api/mcqs/[id]/attempts` with the selected `choiceId` and the stored `userId`. On 201, close the dialog. The list does not need to change.
2. **Cancel** (and the dialog close control) closes the dialog and writes nothing.
3. The server re-checks that the choice belongs to the MCQ and that it is the correct choice. It snapshots `is_correct` onto the new `attempts` row. It must not trust a client-sent `isCorrect`.

This flow ensures:

- A user can preview any question, including one they created.
- They can select and change answers, with immediate `Incorrect Answer` / `Correct Answer` feedback.
- Submit and Cancel are the only ways to leave an attempt, and only Submit persists.

#### API

`POST /api/mcqs/[id]/attempts`

Request body:

```json
{
  "choiceId": "…",
  "userId": "…"
}
```

`userId` is the id from the client store, same trust model as `createdByUserId`.

Response:

- Success (201): `{ "id", "mcqId", "userId", "choiceId", "isCorrect", "createdAt" }`.
- Error (400): missing `userId` or `choiceId`; `userId` matches no user; `choiceId` does not belong to this MCQ; the selected choice is not the correct one (`"Incorrect answer"`).
- Error (404): no MCQ with that id.
- Error (500): unexpected server or database error.

There is no GET-attempts endpoint in this increment. Repeat attempts are allowed; there is still no unique constraint on `(user_id, mcq_id)`.

#### Service

Add `src/lib/services/attempts.ts`, taking `D1Database` as its first argument, matching `mcqs.ts`. It owns all `attempts` SQL. Route handlers must not run SQL.

- `createAttempt(db, { mcqId, userId, choiceId })`
- `UnknownUserError` when the user foreign key rejects the id.
- `McqNotFoundError` when the MCQ id does not exist (reuse the existing class, or return null from a lookup and let the handler map 404).
- `IncorrectAnswerError` when the choice exists on the MCQ but `is_correct = 0`.
- `ChoiceNotOnMcqError` when `choiceId` exists but its `mcq_id` is not this MCQ, or the choice is missing.
- Write the row with `is_correct` copied from the choice at insert time. Numbered placeholders. One insert, then reload the row.

#### UI

Extend the existing Preview dialog rather than adding a second menu item. Keep `'use client'` on the interactive pieces only.

- Every signed-in user, including the author: selectable choices (radio group or clickable list), no Correct badge, `Incorrect Answer` on a wrong pick, `Correct Answer` on a right pick, **Submit** and **Cancel**.
- The list API still returns `isCorrect` on each choice. The attempt UI must not display it. A visitor can still read it in the network panel; do not add a second "answers stripped" endpoint in this increment.

#### What this increment does not do

- A scores page, attempt history, or "you have already answered this".
- Revealing the correct label in copy after a wrong pick. Wrong-pick feedback is only `Incorrect Answer`.
- Recording a row for a wrong pick or for Cancel.

---

## Implementation Phases

**Process:** Implement one phase, stop, and wait for review before starting the next. Do not implement later phases in the same pass. Tests are written before the implementation in each phase, per the project's test-driven approach.

### Phase 1: Database schema - COMPLETED (revised twice, 2026-08-31)

**Objective**: Persist MCQs, their choices, and the attempts table the next phase will need.

**Tasks**:

1. Write `migrations/0002_create_mcq_tables.sql` creating `mcqs`, `choices`, and `attempts` with their constraints and indexes.
2. Cover all three tables with a unit test in the style of `src/lib/users-schema.test.ts`.
3. Apply locally only (`--local`). Never `--remote`.
4. Verify constraints and cascades against the local database, not just the SQL text.

**Deliverables**:

- `migrations/0002_create_mcq_tables.sql`
- `src/lib/mcq-schema.test.ts`

**Test plan** (Vitest; tests written first and confirmed failing before each change):

- [x] `mcqs` has an `id` primary key, required `name` and `question`, and timestamps defaulting to `CURRENT_TIMESTAMP`.
- [x] `mcqs.created_by_user_id` is a required foreign key to `users (id)` with `ON DELETE RESTRICT`.
- [x] No `title`, `description`, `choice_a`–`choice_d`, or `correct_choice` column survives anywhere.
- [x] `choices` has a required `mcq_id` foreign key to `mcqs (id)` with `ON DELETE CASCADE`.
- [x] `choices.label` is constrained to `A`, `B`, `C`, `D`, and `body` is required.
- [x] `choices.is_correct` is constrained to 0 or 1 and defaults to 0.
- [x] `(mcq_id, label)` is unique, and a partial unique index allows at most one correct choice per MCQ.
- [x] `attempts` has required foreign keys to `mcqs`, `users`, and `choices`, with `RESTRICT` on the user and `CASCADE` on the MCQ and the choice.
- [x] `attempts.is_correct` is required and constrained to 0 or 1.
- [x] The migration references `users` only as a foreign key; it does not create or alter that table.

**Result**: `npm run test` passes 43 tests across 11 files; `npm run lint` exits 0. See Troubleshooting for the local re-apply procedure.

Checked against a live local database, not just the SQL text:

| Check | Outcome |
|---|---|
| `mcqs`, `choices`, `attempts` all created | Present in `sqlite_master` |
| Insert an MCQ with four choices and one attempt | 3 statements succeeded |
| Mark a second choice correct on the same MCQ | Rejected: `UNIQUE constraint failed: choices.mcq_id` |
| Insert a second choice labelled `A` on the same MCQ | Rejected: `UNIQUE constraint failed: choices.mcq_id, choices.label` |
| Insert a choice labelled `E` | Rejected: `CHECK constraint failed: label IN ('A', 'B', 'C', 'D')` |
| Delete the MCQ | Its choices and attempts cascaded to zero; the referenced user row survived |

An earlier revision also confirmed that an unknown `created_by_user_id` is rejected with `FOREIGN KEY constraint failed`, which is what Phase 2's `UnknownAuthorError` will map.

### Phase 2: MCQ service - COMPLETED

**Objective**: Centralize all `mcqs` and `choices` SQL behind one server-only module.

**Tasks**:

1. Add `src/lib/services/mcqs.ts` taking a `D1Database` as its first argument, matching the shape of `src/lib/services/users.ts`.
2. Implement `listMcqs`, `getMcq`, `createMcq`, `updateMcq`, `deleteMcq`, each returning an MCQ with its choices attached.
3. Add `McqNotFoundError` for missing ids and `UnknownAuthorError` for a `createdByUserId` with no matching user.
4. Write the MCQ row and its four choice rows atomically with `db.batch()`.
5. On update, modify existing choice rows in place matched on `(mcq_id, label)`. Never delete and re-insert; that would destroy attempt history.
6. Map snake_case rows to camelCase objects, choices ordered by label.
7. Use prepared statements with numbered placeholders (`?1`, `?2`). Read from `all().results`, not `first()`.

**Deliverables**:

- `src/lib/services/mcqs.ts`
- `src/lib/services/mcqs.test.ts` with a mocked D1 binding

**Test plan** (Vitest; write tests first, then the service):

- [x] `listMcqs` returns every MCQ mapped to camelCase, newest first, each with its four choices ordered by label, and `[]` for an empty table.
- [x] `getMcq` returns the MCQ with choices, and `null` when the id does not exist.
- [x] `createMcq` writes the MCQ row and four choice rows in a single `batch()` call.
- [x] `createMcq` throws `UnknownAuthorError` when the foreign key rejects the author id, and writes no MCQ row.
- [x] `updateMcq` updates choice rows in place and issues no `DELETE` against `choices`.
- [x] `updateMcq` refreshes `updated_at` and leaves `created_by_user_id` and `created_at` unchanged.
- [x] `updateMcq` throws `McqNotFoundError` for an unknown id.
- [x] `deleteMcq` removes the MCQ and throws `McqNotFoundError` for an unknown id.
- [x] All statements use numbered placeholders. D1 is mocked; no real database is touched.
- [x] Added during implementation: `updateMcq` can move the correct answer to a later label and back to an earlier one.

**Verification**

`npm run test` passes with 55 tests across 12 files, 12 of them in `src/lib/services/mcqs.test.ts`. `npm run lint` and `npm run build` both pass.

The D1 mock is not a passive recorder. It enforces the constraints declared in migration `0002`: the author foreign key, `UNIQUE (mcq_id, label)`, the one-correct-choice-per-MCQ partial index, and cascading deletion of choices. A batch that raises rolls its statements back, so the "writes no MCQ row" assertion tests something real rather than restating the mock's behaviour.

**Moving the correct answer**

Enforcing "at most one correct choice per MCQ" as an index means an update cannot simply rewrite the four choices in label order. Moving the correct answer from D back to A would set A correct while D was still correct, and the index would reject the statement mid-batch. `updateMcq` therefore clears every `is_correct` flag for the MCQ first, then writes the four choices. The test covering this fails against an implementation without the clearing statement, which was confirmed by removing it.

Two other decisions worth recording:

- `created_at` and `updated_at` are left to the column defaults on insert, as `users` does. Only `updateMcq` sets `updated_at` explicitly.
- `listMcqs` fetches choices for the whole page in one `WHERE mcq_id IN (...)` query with generated numbered placeholders, rather than one query per MCQ.

### Phase 3: HTTP endpoints - COMPLETED

**Objective**: Expose the MCQ service over HTTP.

**Tasks**:

1. `src/app/api/mcqs/route.ts` — `GET` list, `POST` create.
2. `src/app/api/mcqs/[id]/route.ts` — `GET`, `PUT`, `DELETE`.
3. Add one shared validator for the MCQ payload, including the choices array, so create and update cannot drift apart. `createdByUserId` is validated on create only.
4. Map `McqNotFoundError` to 404, `UnknownAuthorError` to 400, and unexpected errors to 500. Handlers must not run SQL.

**Deliverables**:

- Two route handler files
- Colocated tests mocking `@/lib/services/mcqs` and `@/lib/db`

**Test plan** (Vitest; write tests first, mock the service, then the handlers):

- [x] `GET /api/mcqs` returns 200 with the service's list, and `{ "mcqs": [] }` when empty.
- [x] `POST /api/mcqs` returns 201 with the created MCQ and its choices, and calls the service once.
- [x] `POST /api/mcqs` returns 400 for a missing name or question.
- [x] `POST /api/mcqs` returns 400 for three choices, five choices, a duplicate label, or a blank choice body.
- [x] `POST /api/mcqs` returns 400 when no choice is correct, and when two are.
- [x] `POST /api/mcqs` returns 400 when `createdByUserId` is missing or unknown.
- [x] `GET /api/mcqs/[id]` returns 200 with choices, and 404 for an unknown id.
- [x] `PUT /api/mcqs/[id]` returns 200, 400 for invalid bodies, 404 for an unknown id.
- [x] `PUT /api/mcqs/[id]` ignores a `createdByUserId` in the body and does not pass it to the service.
- [x] `DELETE /api/mcqs/[id]` returns 200 `{ "ok": true }`, and 404 for an unknown id.
- [x] Unexpected service errors return 500 and do not leak the error message.

**Verification**

`npm run test` passes with 70 tests across 14 files, 15 of them in the two route test files. `npm run lint` and `npm run build` both pass. The production build lists `ƒ /api/mcqs` and `ƒ /api/mcqs/[id]`.

Handlers call the mocked service only. They contain no SQL. Create and update share `parseMcqPayload` in `src/lib/http.ts`, so a three-choice body is rejected the same way on both. `createdByUserId` is read only in `POST`; `PUT` never passes it to `updateMcq`.

`McqNotFoundError` maps to 404, `UnknownAuthorError` to 400, and anything else to 500 with a generic string. Tests assert the raw `d1 down` message does not appear in the JSON.

### Phase 4: MCQ list UI - COMPLETED

**Objective**: Replace the stub `/mcq` with the table, the actions menu, preview, and delete.

**Tasks**:

1. Add the dropdown menu component: `npx shadcn@latest add @shadcn/dropdown-menu`.
2. Build the MCQ table component with Name, Question, and Actions columns.
3. Build the ellipsis dropdown with Edit, Preview, and Delete.
4. Build the preview dialog and the delete confirmation dialog.
5. Add the "Create" button above the table and the empty state.
6. Rewrite `src/app/mcq/page.tsx` around the table; keep logout available. Retire `mcq-stub.tsx` and its assertions.

**Deliverables**:

- `src/components/ui/dropdown-menu.tsx` (generated)
- `src/components/mcq/mcq-table.tsx`, `mcq-row-actions.tsx`, `mcq-preview-dialog.tsx`, `delete-mcq-dialog.tsx`
- Colocated component tests

**Test plan** (Vitest + Testing Library; write tests first):

- [x] The table renders a row per MCQ with its name and question text.
- [x] The empty state appears when there are no MCQs, and the table does not.
- [x] A failed load shows an error message rather than the empty state.
- [x] The actions trigger is reachable by role and accessible name, and opens a menu with Edit, Preview, and Delete.
- [x] Preview shows the name, the full question, all four choices with their labels, and marks the correct one.
- [x] Delete asks for confirmation first; cancelling issues no request.
- [x] Confirming delete sends `DELETE /api/mcqs/[id]` and the row disappears from the list.
- [x] Edit navigates to `/mcq/[id]/edit`; Create navigates to `/mcq/new`.

**Verification**

`npm run test` passes with 77 tests across 15 files, 8 of them in `src/components/mcq/mcq-list.test.tsx`. `npm run lint` and `npm run build` both pass.

`/mcq` is a server page that renders the client `McqList`. That list loads `GET /api/mcqs`, owns empty/error/loading, and keeps logout. The table, row actions, preview dialog, and delete dialog are separate client components. `mcq-stub.tsx` and its assertions are gone.

Create is a link to `/mcq/new`. Edit uses the router to `/mcq/[id]/edit`. Those pages are still Phase 5; following the links will 404 until then.

The actions trigger's accessible name is `Actions for {name}` so a screen reader can tell which row it belongs to. Preview is an attempt for every signed-in user and only Submit writes an attempt.

### Phase 5: Create and edit page - COMPLETED

**Objective**: A teacher can write a new MCQ and change an existing one.

**Tasks**:

1. Add the client user-id store and write to it from the register and login forms; clear it from the logout control.
2. Build a shared MCQ form component used by both routes, mapping four labelled inputs plus one correct-answer selector to the `choices` array.
3. `src/app/mcq/new/page.tsx` — empty form, POST on save with `createdByUserId` from the store.
4. `src/app/mcq/[id]/edit/page.tsx` — form pre-populated from the API, PUT on save.
5. Wire Cancel to return to `/mcq` without saving.
6. Surface server validation errors on the form; do not navigate on failure.

**Deliverables**:

- `src/lib/current-user.ts` and its test
- `src/components/mcq/mcq-form.tsx`
- `src/app/mcq/new/page.tsx`, `src/app/mcq/[id]/edit/page.tsx`
- Colocated form tests

**Test plan** (Vitest + Testing Library; write tests first):

- [x] The store round-trips a user id, returns null when nothing is stored, and clears on demand.
- [x] A successful register and a successful login each write the returned user id to the store.
- [x] Logout clears the stored user id before navigating to `/login`.
- [x] The create form renders name, question, four labelled choice fields, and a correct-answer selector, and no author field.
- [x] Saving a valid new MCQ POSTs a four-entry `choices` array with exactly one `isCorrect`, plus `createdByUserId` from the store, and navigates to `/mcq`.
- [x] With no stored user id, the create page sends no request and redirects to `/login`.
- [x] Submitting with an empty name, an empty question, an empty choice, or no correct answer selected shows an error and sends no request.
- [x] A 400 or 500 response keeps the teacher on the page with an error shown.
- [x] The edit form pre-populates every field, with the correct-answer selector matching the stored correct choice.
- [x] Saving an edit sends `PUT /api/mcqs/[id]` without `createdByUserId`, and navigates to `/mcq` on 200.
- [x] Cancel navigates to `/mcq` and sends no request.
- [x] A 404 while loading the edit page shows a not-found message with a link back to `/mcq`.

**Verification**

`npm run test` passes with 87 tests across 17 files. `npm run lint` and `npm run build` both pass. The production build lists `/mcq/new` and `/mcq/[id]/edit`.

`src/lib/current-user.ts` is a `localStorage` convenience store, not a session. Register and login write `user.id` on success. Logout clears it before navigating to `/login`. Opening `/mcq/new` without a stored id sends the teacher to `/login` and does not POST.

Create and edit share `McqForm`. The correct-answer radios are the only way `isCorrect` is set, so the form cannot mark two. Client validation runs before fetch. Cancel is a link to `/mcq`. A 404 on edit load shows a not-found message and a link back; the save form is not shown.

### Phase 6: Verify - BLOCKED

**Objective**: Prove the phase works before calling it done.

**Tasks**:

1. `npm run test`
2. `npm run lint`
3. `npm run build`
4. Exercise login → `/mcq` → create → edit → preview → delete in the browser, and with `npm run preview` where D1 behavior matters.

**Deliverables**:

- Reported command results, not inspection-only claims

**Test plan** (commands + browser, not new Vitest cases):

- [ ] `npm run test` passes with the new suites included. Official run: 6 failed / 92 passed (98) in 20 files. Failures are unfinished Phase 7 files (`attempts` route + attempt Preview tests). CRUD-only: 87 passed / 17 files when those files are excluded.
- [x] `npm run lint` exits 0.
- [ ] `npm run build` succeeds and lists `/mcq`, `/mcq/new`, `/mcq/[id]/edit`, and the two API routes. Official run failed: `attemptErrorResponse` is imported from `@/lib/http` by `src/app/api/mcqs/[id]/attempts/route.ts` but is not exported. `npm run preview` was not started because it uses the same build.
- [x] Full round trip against a local D1: register or log in, create an MCQ, see it in the table, edit it, preview it, delete it. Exercised over HTTP against `localhost:3000` (`next dev` + D1 via `getDb()`), not by clicking the UI. Pages returned 200: `/login`, `/mcq`, `/mcq/new`, `/mcq/[id]/edit`. Register 201, login 200, create 201, list included the row, GET (preview) 200, PUT 200, DELETE 200, subsequent GET 404.
- [x] A created MCQ has exactly four `choices` rows and one with `is_correct = 1`. Confirmed with `wrangler d1 execute quizmakerapp-db --local`.
- [x] Editing an MCQ leaves its choice ids unchanged. PUT 200; the four choice ids were identical before and after.
- [x] Deleting an MCQ leaves no orphaned `choices` rows. After DELETE, `SELECT COUNT(*) FROM choices WHERE mcq_id IN (...)` returned `0`.

**Verification**

CRUD from Phases 1–5 works against local D1. Phase 6 is not signed off: unfinished Phase 7 files in the working tree make the official test suite and production build fail. Those files were left in place; Phase 7 was not implemented. There were no browser tools, so the form/table/dialog clicks were not exercised.

### Phase 7: Quiz attempts - COMPLETED

**Objective**: A signed-in user who did not author an MCQ can attempt it from Preview, with immediate feedback on a wrong choice, and a Submit that writes `attempts`.

**Tasks**:

1. Add `src/lib/services/attempts.ts` and its test, writing one `attempts` row from `mcqId`, `userId`, and `choiceId`, snapshotting `is_correct` from the choice.
2. `src/app/api/mcqs/[id]/attempts/route.ts` — `POST` only. Validate `choiceId` and `userId`, call the service, map errors. No SQL.
3. Extend the Preview dialog: every signed-in user, including the author, gets selectable choices, `Incorrect Answer` on a wrong pick, `Correct Answer` on a right pick, Submit enabled only when the pick is correct, Cancel writes nothing.
4. If the stored user id is missing when a non-author opens Preview, send them to `/login` and do not POST.

**Deliverables**:

- `src/lib/services/attempts.ts` and `src/lib/services/attempts.test.ts`
- `src/app/api/mcqs/[id]/attempts/route.ts` and its colocated test
- Updated preview / attempt dialog and its tests

**Test plan** (Vitest; write tests first):

- [x] `createAttempt` inserts one row with `is_correct` copied from the choice, and throws when the user, MCQ, or choice is missing or the choice is on a different MCQ.
- [x] `createAttempt` throws `IncorrectAnswerError` when the choice is not the correct one, and writes no row.
- [x] `POST /api/mcqs/[id]/attempts` returns 201 with the attempt, 400 for an incorrect choice with the message `Incorrect answer`, 404 for an unknown MCQ, and 500 without leaking the error.
- [x] The author's Preview uses the same selectable attempt flow as any other signed-in user (no read-only Correct badge).
- [x] A non-author's Preview hides the Correct badge, shows Submit and Cancel, and does not POST on open.
- [x] Picking a wrong choice shows `Incorrect Answer` and does not enable Submit or send a request.
- [x] Changing from a wrong choice to the correct one shows `Correct Answer` and enables Submit.
- [x] Submit POSTs `{ choiceId, userId }` and closes the dialog on 201.
- [x] Cancel closes the dialog and sends no request.
- [x] Opening Preview with no stored user id redirects to `/login` and sends no request.

**Verification**

`npm run test` passes with 102 tests across 20 files. `npm run lint` exits 0. `npm run build` succeeds and lists `ƒ /api/mcqs/[id]/attempts`.

`createAttempt` copies `is_correct` from the choice and does not insert on a wrong pick. Preview is the attempt flow for every signed-in user, including the author: radios, `Incorrect Answer` on a wrong pick, `Correct Answer` on a right pick, and Submit only after the correct choice. Preview with no stored user id sends the teacher to `/login`.

---

## Technical Implementation Details

### Key Files

- `migrations/0002_create_mcq_tables.sql` — `mcqs`, `choices`, and `attempts`. **Exists (Phase 1).**
- `src/lib/mcq-schema.test.ts` — migration assertions for all three tables. **Exists (Phase 1).**
- `src/lib/services/mcqs.ts` — all `mcqs` and `choices` SQL.
- `src/lib/services/attempts.ts` — all `attempts` SQL. **Exists (Phase 7).**
- `src/lib/services/mcqs.test.ts` — mocked D1 coverage.
- `src/lib/current-user.ts` — client-side store for the signed-in user id. **Exists (Phase 5).**
- `src/lib/current-user.test.ts` — store round-trip. **Exists (Phase 5).**
- `src/app/api/mcqs/route.ts` — list and create. **Exists (Phase 3).**
- `src/app/api/mcqs/[id]/route.ts` — read, update, delete. **Exists (Phase 3).**
- `src/app/api/mcqs/[id]/attempts/route.ts` — record an attempt. **Exists (Phase 7).**
- `src/app/api/mcqs/route.test.ts` and `src/app/api/mcqs/[id]/route.test.ts` — handlers mocked against the service. **Exists (Phase 3).**
- `src/lib/http.ts` — `parseMcqPayload`, `mcqErrorResponse`, and `attemptErrorResponse`. **Updated (Phase 7).**
- `src/components/ui/dropdown-menu.tsx` — generated. **Exists (Phase 4).**
- `src/components/mcq/mcq-list.tsx` — loads the bank, header, empty/error states. **Exists (Phase 4).**
- `src/components/mcq/mcq-list.test.tsx` — list, menu, preview, and delete. **Exists (Phase 4).**
- `src/components/mcq/mcq-table.tsx` — the table. **Exists (Phase 4).**
- `src/components/mcq/mcq-row-actions.tsx` — ellipsis dropdown. **Exists (Phase 4).**
- `src/components/mcq/mcq-preview-dialog.tsx` — shared attempt preview for every signed-in user. **Updated (2026-09-02).**
- `src/components/mcq/delete-mcq-dialog.tsx` — delete confirmation. **Exists (Phase 4).**
- `src/components/mcq/mcq-form.tsx` — shared create/edit form. **Exists (Phase 5).**
- `src/components/mcq/mcq-form.test.tsx` — create and edit page coverage. **Exists (Phase 5).**
- `src/components/mcq/mcq-new-page.tsx` — create flow. **Exists (Phase 5).**
- `src/components/mcq/mcq-edit-page.tsx` — edit flow. **Exists (Phase 5).**
- `src/app/mcq/page.tsx` — list page (replaces the stub). **Updated (Phase 4).**
- `src/app/mcq/new/page.tsx` — create page. **Exists (Phase 5).**
- `src/app/mcq/[id]/edit/page.tsx` — edit page. **Exists (Phase 5).**

Existing files reused: `src/lib/db.ts` (`getDb`), `src/lib/http.ts` (validators and `jsonError`), `src/components/auth/logout-button.tsx`.

Existing files modified in Phase 5: `src/components/auth/register-form.tsx` and `src/components/auth/login-form.tsx` (write the returned user id to the store), `src/components/auth/logout-button.tsx` (clear it).

### Implementation Patterns

```typescript
// Create: MCQ row and its four choices go in one atomic batch.
await db.batch([
  db.prepare(
    `INSERT INTO mcqs (id, name, question, created_by_user_id)
     VALUES (?1, ?2, ?3, ?4)`,
  ).bind(mcqId, name, question, createdByUserId),
  ...choices.map((choice) =>
    db.prepare(
      `INSERT INTO choices (id, mcq_id, label, body, is_correct)
       VALUES (?1, ?2, ?3, ?4, ?5)`,
    ).bind(generateId(), mcqId, choice.label, choice.body, choice.isCorrect ? 1 : 0),
  ),
]);
```

```typescript
// Update: modify choices in place, matched on label. Never DELETE + INSERT,
// or every attempt referencing those choice rows cascades away.
db.prepare(
  `UPDATE choices SET body = ?1, is_correct = ?2 WHERE mcq_id = ?3 AND label = ?4`,
).bind(choice.body, choice.isCorrect ? 1 : 0, mcqId, choice.label);
```

```typescript
// Read: one query per table, joined in memory, rather than a row-per-choice join
// that has to be de-duplicated.
const result = await db
  .prepare(
    `SELECT id, mcq_id, label, body, is_correct
     FROM choices WHERE mcq_id IN (…) ORDER BY mcq_id, label`,
  )
  .all();
```

```typescript
// Handler: validate, delegate, map errors. No SQL here.
try {
  const db = await getDb();
  const mcq = await updateMcq(db, id, input);
  return NextResponse.json(mcq);
} catch (error) {
  if (error instanceof McqNotFoundError) {
    return jsonError(404, "Question not found");
  }
  return jsonError(500, "Unable to update question");
}
```

### Important Notes

- Never import `src/lib/services/mcqs.ts` or `src/lib/db.ts` into a `'use client'` file. `src/lib/current-user.ts` is the opposite: browser-only, and must not be imported by server code.
- `npm run dev` runs on Node; D1 behavior needs `npm run preview`.
- Do not apply migrations with `--remote`. Do not deploy.
- `is_correct` is an integer, not a boolean. Convert at the service boundary so the rest of the code sees `isCorrect: boolean`.
- Updating an MCQ must update choice rows in place. Deleting and re-inserting them destroys attempt history through the cascade.
- `created_by_user_id` and `created_at` are write-once. Only the create path sets them.
- Nothing writes to `attempts` in Phases 1–6. Phase 7 is the first writer. If you find yourself inserting into it during a CRUD phase, stop.
- Known limitation: because there are no sessions, the MCQ routes are unauthenticated and `created_by_user_id` is whatever the client claims. Any visitor who reaches `/mcq` can create, edit, and delete. This is inherited from the previous phase and is not fixed here.

---

## Acceptance Criteria

- [ ] `/mcq` lists every saved MCQ in a shadcn `Table` with name, question, and actions.
- [ ] An empty bank shows an empty state with a call to action, not a bare table.
- [ ] The actions column is a three-dot vertical menu offering Edit, Preview, and Delete.
- [ ] Preview shows the name, the question, and all four labelled choices as selectable answers for every signed-in user, including the author.
- [ ] A wrong pick shows `Incorrect Answer`; a right pick shows `Correct Answer`. Submit is enabled only when the pick is correct.
- [ ] Submit records one `attempts` row; Cancel records nothing.
- [ ] Delete asks for confirmation; cancelling leaves the MCQ in place.
- [ ] Confirming delete removes the MCQ and its choices from D1 and from the table.
- [ ] "Create" above the table opens `/mcq/new`.
- [ ] Saving a valid new MCQ stores one `mcqs` row and exactly four `choices` rows, and returns the teacher to `/mcq`, where it appears.
- [ ] Exactly one stored choice per MCQ has `is_correct = 1`.
- [ ] A created MCQ records the signed-in teacher's id in `created_by_user_id`.
- [ ] Edit opens the MCQ pre-populated; saving updates the row, refreshes `updated_at`, and leaves `created_by_user_id`, `created_at`, and the choice ids untouched.
- [ ] Cancel on create or edit returns to `/mcq` and changes nothing.
- [ ] An MCQ cannot be saved without a name, a question, four non-blank choices, and exactly one correct answer.
- [ ] A `createdByUserId` that matches no user is rejected rather than stored.
- [ ] All MCQ and choice SQL lives in the MCQ service; route handlers contain none.
- [ ] The `attempts` table exists with its foreign keys. Phases 1–6 do not write to it. Phase 7 does.
- [ ] Register, login, and logout still work unchanged, and now maintain the stored user id.
- [ ] `npm run test`, `npm run lint`, and `npm run build` succeed.

---

## Success Metrics

| Metric | Target | How Measured |
|--------|--------|--------------|
| Create round trip | MCQ saved and visible in the table | POST 201 followed by the row appearing on `/mcq` |
| Choice integrity | Exactly 4 choices, exactly 1 correct, per MCQ | Local D1 `GROUP BY mcq_id` counts |
| Edit round trip | Changes persist across a reload | PUT 200, then reload `/mcq` and confirm the new name |
| Attempt history preserved | Choice ids survive an edit | Compare choice ids before and after a PUT |
| Delete round trip | MCQ, choices, and attempts all gone | DELETE 200, then local D1 queries return no rows |
| Authorship recorded | Every MCQ has a valid `created_by_user_id` | Local D1 query joining `mcqs` to `users` returns no orphans |
| Accidental deletion | Zero deletes without confirmation | Confirmation dialog required before the request fires |

This phase is a CRUD foundation, not a growth experiment. These checks are enough to know the question bank works before answering and quiz building start.

---

## Dependencies

### External Dependencies

- Cloudflare D1 (`DB`) — persistence for all three tables
- Next.js App Router route handlers — the HTTP API
- `localStorage` — client-side store for the signed-in user id

### Internal Dependencies

- `getDb()` in `src/lib/db.ts` — server access to `env.DB`
- `src/lib/http.ts` — validation helpers and `jsonError`
- MCQ service in `src/lib/services/mcqs.ts` — all MCQ and choice SQL
- `users` table from `migrations/0001_create_users.sql` — target of the `created_by_user_id` and `attempts.user_id` foreign keys
- `/api/register` and `/api/login` — source of the user id the client stores
- shadcn/ui `table`, `button`, `dialog`, `field`, `input`, `label` — already installed
- shadcn/ui `dropdown-menu` — **must be generated** with `npx shadcn@latest add @shadcn/dropdown-menu` in Phase 4. It is a source file built on `@base-ui/react`, which is already a dependency; no new npm package.
- Lucide `MoreVertical` — ellipsis icon, from the installed `lucide-react`

No new npm dependencies are proposed. Zod is still not installed; validation stays hand-written in `src/lib/http.ts`.

---

## Risks and Mitigation

### Technical Risks

- **Risk**: Editing an MCQ by deleting and re-inserting its choices would cascade away every attempt that referenced those rows. The schema cannot prevent this; it looks like a perfectly ordinary implementation.
- **Mitigation**: Update choice rows in place, matched on `(mcq_id, label)`. Phase 2 has an explicit test asserting that `updateMcq` issues no `DELETE` against `choices`, and Important Notes calls it out.

- **Risk**: An MCQ row could be written without its choices if a failure lands between the two inserts, leaving a question with no answers.
- **Mitigation**: Write both in a single `db.batch()`, which D1 executes atomically.

- **Risk**: "Exactly one correct choice" cannot be expressed as a SQLite constraint. The partial unique index only enforces *at most* one.
- **Mitigation**: Validation enforces the other half on every create and update. The index still catches the more damaging case of two correct answers reaching the database.

- **Risk**: `created_by_user_id` is supplied by the client and cannot be verified, because the previous phase shipped no sessions. A teacher can attribute an MCQ to anyone, and the API is unauthenticated besides.
- **Mitigation**: Accept for this teaching sprint and record it plainly here and in Important Notes. The foreign key at least guarantees the id belongs to a real user. Do not build features that treat authorship as trustworthy.

- **Risk**: `ON DELETE RESTRICT` on `mcqs.created_by_user_id` and `attempts.user_id` changes the behavior of `deleteUser` from the previous phase — deleting a teacher who authored MCQs now fails at the database.
- **Mitigation**: Intentional; a shared bank should not lose questions when an account goes away. The user service surfaces the constraint error rather than swallowing it. Reassigning or anonymizing authorship is a follow-up decision, not a silent cascade.

- **Risk**: The `attempts` table is built a phase before anything uses it, so its shape is a guess that may not survive contact with the answering feature.
- **Mitigation**: Keep it minimal — who, which MCQ, which choice, right or wrong, when. Anything richer (timing, partial credit, sessions) waits until the feature that needs it. It has no dependants yet, so changing it later is cheap.

- **Risk**: The user id is stored in `localStorage`, so clearing site data or opening a different browser leaves a teacher unable to create MCQs even though the UI looks signed in.
- **Mitigation**: Treat a missing id as "not signed in" and redirect to `/login` instead of posting an incomplete payload.

- **Risk**: The dropdown menu is a Base UI portal component, and portalled menus are a common source of flaky Testing Library queries.
- **Mitigation**: Give the trigger an accessible name, query menu items by role after opening, and use `userEvent` rather than `fireEvent`.

- **Risk**: Vitest cannot reach real D1, so a service that passes tests may still fail against Wrangler — foreign keys, cascades, and `batch()` atomicity are all invisible to a mocked binding.
- **Mitigation**: Mock D1 in unit tests per the testing skill, and verify constraints and cascades directly against the local database, as Phase 1 did.

- **Risk**: The list page fetches after mount, so an error can look identical to an empty bank.
- **Mitigation**: Track loading, error, and empty as three distinct states, and assert on all three.

### User Experience Risks

- **Risk**: Delete is irreversible with no undo, and now silently takes choices and attempts with it.
- **Mitigation**: Require confirmation naming the MCQ and stating that its choices go too. Soft delete is explicitly out of scope.

- **Risk**: Cancel silently discards a half-written question.
- **Mitigation**: Accept for this phase; Cancel is an explicit action. An "unsaved changes" prompt is a later refinement.

- **Risk**: `name` and `question` are easy to confuse, and a teacher may retype the question into both.
- **Mitigation**: Label them clearly and give the name field helper text describing it as a short label for the bank.

- **Risk**: Long question text breaks the table layout.
- **Mitigation**: The shadcn table wrapper scrolls horizontally. Constrain column widths and truncate the question cell, with the full text available in Preview.

---

## Troubleshooting Guide

### Re-applying an edited migration locally

**Problem**: Migration `0002` was edited after it had already been applied, so `wrangler d1 migrations apply` reports nothing to do and the local tables keep the old shape.
**Cause**: Wrangler records applied migrations by filename in the `d1_migrations` table and does not re-run one it has already seen. Renaming the file does not help on its own, because the old filename is still recorded.
**Solution**: Locally only, drop the tables and delete the bookkeeping rows, then re-apply. Drop in dependency order, children first:

```bash
npx wrangler d1 execute quizmakerapp-db --local --command "DROP TABLE IF EXISTS attempts"
npx wrangler d1 execute quizmakerapp-db --local --command "DROP TABLE IF EXISTS choices"
npx wrangler d1 execute quizmakerapp-db --local --command "DROP TABLE IF EXISTS mcqs"
npx wrangler d1 execute quizmakerapp-db --local --command "DELETE FROM d1_migrations WHERE name LIKE '0002%'"
npx wrangler d1 migrations apply quizmakerapp-db --local
```

This is safe only because the migration has never been applied remotely. Once a migration has shipped, change the schema with a new numbered migration instead.
**Code Reference**: `migrations/0002_create_mcq_tables.sql`

---

## Notes for AI Agents

When working with this PRD:

1. Start by reading Overview and Hypothesis for intent.
2. Read "Revisions to this PRD" before the schema. There is no `questions` table, no `title`, no `description`, no `choice_a`–`choice_d`, and no `correct_choice`. The tables are `mcqs`, `choices`, and `attempts`.
3. Honor Scope (In / Out / Cut). Do not build quizzes, search, pagination, extra question types, ownership enforcement, or an attempts history page. Quiz attempts are Phase 7 only; do not start them during Phases 1–6.
4. Treat this file as the source of truth for the current sprint, as stated in `AGENTS.md`.
5. Work test-first: write the phase's failing tests, then the implementation.
6. Update phase status markers as work progresses. Stop after the current phase and wait for the human before starting the next.
7. Add real paths and patterns under Technical Implementation Details as code is written.
8. Mark acceptance criteria when the behavior works, not when files merely exist.
9. Add troubleshooting entries when bugs are found and fixed.
10. Cite code as `filepath:line-number`.
11. Ask before adding dependencies. Do not deploy. Do not apply D1 migrations remotely.
12. All MCQ and choice SQL goes through the MCQ service. Route handlers must not embed SQL.
13. An MCQ is always read and written together with its choices, atomically.
14. Never delete and re-insert choice rows on an edit. Update them in place.
15. `created_by_user_id` is write-once and client-supplied. Never trust it for authorization.
16. Do not write to `attempts` until Phase 7. In Phase 7, snapshot `is_correct` from the choice row; never trust a client-sent flag. Immediate "Incorrect answer" feedback must not insert a row.
17. Do not regress register, login, logout, or MCQ CRUD from earlier phases.
18. Preview is the attempt flow for every signed-in user, including the author. Do not restore a read-only author-only Correct badge.

---

## Current Status

**Last Updated**: 2026-09-02
**Current Phase**: Phase 7 - Quiz attempts
**Status**: COMPLETED — author can now attempt their own question from Preview
**Next Steps**: This PRD has no further implementation phase. Commit and push the author-preview fix when asked.
