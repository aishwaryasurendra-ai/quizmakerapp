import { beforeEach, describe, expect, it } from "vitest";

import {
	McqNotFoundError,
	UnknownAuthorError,
	createMcq,
	deleteMcq,
	getMcq,
	listMcqs,
	updateMcq,
} from "@/lib/services/mcqs";

type McqRow = {
	id: string;
	name: string;
	question: string;
	created_by_user_id: string;
	created_at: string;
	updated_at: string;
};

type ChoiceRow = {
	id: string;
	mcq_id: string;
	label: string;
	body: string;
	is_correct: number;
};

type Statement = { sql: string; bound: unknown[] };

const KNOWN_USER = "user-1";

/**
 * An in-memory stand-in for D1 that enforces the constraints declared in
 * migrations/0002_create_mcq_tables.sql: the author foreign key, one label per
 * MCQ, at most one correct choice per MCQ, and cascading deletes. Without those
 * checks a passing test would say nothing about whether the real database would
 * accept the same statements.
 */
function createMemoryDb() {
	const mcqs: McqRow[] = [];
	const choices: ChoiceRow[] = [];
	const preparedSql: string[] = [];
	const batches: Statement[][] = [];
	let clock = 0;

	function nextTimestamp() {
		clock += 1;
		return `2026-08-31T00:00:${String(clock).padStart(2, "0")}.000Z`;
	}

	function boundColumns(sql: string, table: string, bound: unknown[]) {
		const columns = sql
			.match(new RegExp(`INSERT INTO ${table}\\s*\\(([^)]+)\\)`, "i"))?.[1]
			.split(",")
			.map((part) => part.trim());

		if (!columns) {
			throw new Error(`Unsupported insert SQL: ${sql}`);
		}

		const record: Record<string, unknown> = {};
		columns.forEach((column, index) => {
			record[column] = bound[index];
		});
		return record;
	}

	function assertChoiceConstraints(candidate: ChoiceRow) {
		if (!mcqs.some((row) => row.id === candidate.mcq_id)) {
			throw new Error("FOREIGN KEY constraint failed");
		}
		if (
			choices.some(
				(row) =>
					row.id !== candidate.id &&
					row.mcq_id === candidate.mcq_id &&
					row.label === candidate.label,
			)
		) {
			throw new Error("UNIQUE constraint failed: choices.mcq_id, choices.label");
		}
		if (
			candidate.is_correct === 1 &&
			choices.some(
				(row) =>
					row.id !== candidate.id && row.mcq_id === candidate.mcq_id && row.is_correct === 1,
			)
		) {
			throw new Error("UNIQUE constraint failed: choices.mcq_id");
		}
	}

	function applyStatement({ sql, bound }: Statement) {
		if (/^\s*INSERT INTO mcqs/i.test(sql)) {
			const record = boundColumns(sql, "mcqs", bound);
			if (!String(record.created_by_user_id) || record.created_by_user_id !== KNOWN_USER) {
				throw new Error("FOREIGN KEY constraint failed");
			}
			const now = nextTimestamp();
			mcqs.push({
				id: String(record.id),
				name: String(record.name),
				question: String(record.question),
				created_by_user_id: String(record.created_by_user_id),
				created_at: now,
				updated_at: now,
			});
			return;
		}

		if (/^\s*INSERT INTO choices/i.test(sql)) {
			const record = boundColumns(sql, "choices", bound);
			const candidate: ChoiceRow = {
				id: String(record.id),
				mcq_id: String(record.mcq_id),
				label: String(record.label),
				body: String(record.body),
				is_correct: Number(record.is_correct ?? 0),
			};
			assertChoiceConstraints(candidate);
			choices.push(candidate);
			return;
		}

		if (/^\s*UPDATE mcqs/i.test(sql)) {
			const id = bound[bound.length - 1];
			const row = mcqs.find((mcq) => mcq.id === id);
			if (row) {
				row.name = String(bound[0]);
				row.question = String(bound[1]);
				row.updated_at = String(bound[2]);
			}
			return;
		}

		if (/^\s*UPDATE choices SET is_correct = 0/i.test(sql)) {
			for (const row of choices) {
				if (row.mcq_id === bound[0]) {
					row.is_correct = 0;
				}
			}
			return;
		}

		if (/^\s*UPDATE choices/i.test(sql)) {
			const [body, isCorrect, mcqId, label] = bound;
			const row = choices.find((choice) => choice.mcq_id === mcqId && choice.label === label);
			if (row) {
				assertChoiceConstraints({ ...row, body: String(body), is_correct: Number(isCorrect) });
				row.body = String(body);
				row.is_correct = Number(isCorrect);
			}
			return;
		}

		if (/^\s*DELETE FROM mcqs/i.test(sql)) {
			const id = bound[0];
			const index = mcqs.findIndex((row) => row.id === id);
			if (index >= 0) {
				mcqs.splice(index, 1);
			}
			for (let i = choices.length - 1; i >= 0; i -= 1) {
				if (choices[i].mcq_id === id) {
					choices.splice(i, 1);
				}
			}
			return;
		}

		throw new Error(`Unsupported SQL: ${sql}`);
	}

	function applySelect({ sql, bound }: Statement): unknown[] {
		if (/FROM mcqs/i.test(sql)) {
			if (/WHERE id = \?1/i.test(sql)) {
				return mcqs.filter((row) => row.id === bound[0]);
			}
			return [...mcqs].sort((left, right) => right.created_at.localeCompare(left.created_at));
		}

		if (/FROM choices/i.test(sql)) {
			const ids = /mcq_id IN/i.test(sql) ? bound : [bound[0]];
			return choices
				.filter((row) => ids.includes(row.mcq_id))
				.sort(
					(left, right) =>
						left.mcq_id.localeCompare(right.mcq_id) || left.label.localeCompare(right.label),
				);
		}

		return [];
	}

	const db = {
		mcqs,
		choices,
		preparedSql,
		batches,
		prepare(sql: string) {
			preparedSql.push(sql);
			const statement: Statement & Record<string, unknown> = { sql, bound: [] };
			statement.bind = (...values: unknown[]) => {
				statement.bound = values;
				return statement;
			};
			statement.all = async () => ({ results: applySelect(statement) });
			statement.run = async () => {
				applyStatement(statement);
				return { success: true };
			};
			return statement;
		},
		async batch(statements: Statement[]) {
			batches.push(statements);

			const mcqsSnapshot = mcqs.map((row) => ({ ...row }));
			const choicesSnapshot = choices.map((row) => ({ ...row }));

			try {
				for (const statement of statements) {
					applyStatement(statement);
				}
			} catch (error) {
				mcqs.splice(0, mcqs.length, ...mcqsSnapshot);
				choices.splice(0, choices.length, ...choicesSnapshot);
				throw error;
			}

			return statements.map(() => ({ success: true }));
		},
	};

	return db;
}

const planets = {
	name: "Inner planets",
	question: "Which planet is closest to the Sun?",
	createdByUserId: KNOWN_USER,
	choices: [
		{ label: "A" as const, body: "Mercury", isCorrect: true },
		{ label: "B" as const, body: "Venus", isCorrect: false },
		{ label: "C" as const, body: "Earth", isCorrect: false },
		{ label: "D" as const, body: "Mars", isCorrect: false },
	],
};

describe("mcq service", () => {
	let db: ReturnType<typeof createMemoryDb>;

	beforeEach(() => {
		db = createMemoryDb();
	});

	it("create stores the question and its four choices, and returns them labelled", async () => {
		const created = await createMcq(db as never, planets);

		expect(created.name).toBe("Inner planets");
		expect(created.question).toBe("Which planet is closest to the Sun?");
		expect(created.createdByUserId).toBe(KNOWN_USER);
		expect(created.choices.map((choice) => choice.label)).toEqual(["A", "B", "C", "D"]);
		expect(created.choices.map((choice) => choice.body)).toEqual([
			"Mercury",
			"Venus",
			"Earth",
			"Mars",
		]);
		expect(created.choices.filter((choice) => choice.isCorrect)).toHaveLength(1);
		expect(created.choices[0].isCorrect).toBe(true);

		expect(db.mcqs).toHaveLength(1);
		expect(db.choices).toHaveLength(4);
	});

	it("create writes the question and every choice in one batch", async () => {
		await createMcq(db as never, planets);

		expect(db.batches).toHaveLength(1);
		expect(db.batches[0]).toHaveLength(5);
	});

	it("create rejects an unknown author and leaves no partial question behind", async () => {
		await expect(
			createMcq(db as never, { ...planets, createdByUserId: "ghost-user" }),
		).rejects.toBeInstanceOf(UnknownAuthorError);

		expect(db.mcqs).toHaveLength(0);
		expect(db.choices).toHaveLength(0);
	});

	it("list returns every question newest first with its choices, and an empty bank as an empty array", async () => {
		expect(await listMcqs(db as never)).toEqual([]);

		await createMcq(db as never, planets);
		await createMcq(db as never, { ...planets, name: "Oceans", question: "Largest ocean?" });

		const all = await listMcqs(db as never);

		expect(all.map((mcq) => mcq.name)).toEqual(["Oceans", "Inner planets"]);
		expect(all[0].choices).toHaveLength(4);
		expect(all[1].choices.map((choice) => choice.label)).toEqual(["A", "B", "C", "D"]);
	});

	it("get returns the question with its choices, and null for an unknown id", async () => {
		const created = await createMcq(db as never, planets);

		const found = await getMcq(db as never, created.id);

		expect(found?.id).toBe(created.id);
		expect(found?.choices).toHaveLength(4);
		expect(await getMcq(db as never, "missing-id")).toBeNull();
	});

	it("update edits choices in place, keeping their ids so attempt history survives", async () => {
		const created = await createMcq(db as never, planets);
		const idsBefore = created.choices.map((choice) => choice.id);

		const updated = await updateMcq(db as never, created.id, {
			name: "Inner planets, revised",
			question: "Which planet orbits closest to the Sun?",
			choices: [
				{ label: "A", body: "Mercury", isCorrect: true },
				{ label: "B", body: "Venus", isCorrect: false },
				{ label: "C", body: "Earth", isCorrect: false },
				{ label: "D", body: "Jupiter", isCorrect: false },
			],
		});

		expect(updated.name).toBe("Inner planets, revised");
		expect(updated.choices.map((choice) => choice.body)).toEqual([
			"Mercury",
			"Venus",
			"Earth",
			"Jupiter",
		]);
		expect(updated.choices.map((choice) => choice.id)).toEqual(idsBefore);
		expect(db.choices).toHaveLength(4);
	});

	it("update never deletes choice rows", async () => {
		const created = await createMcq(db as never, planets);
		await updateMcq(db as never, created.id, planets);

		expect(db.preparedSql.some((sql) => /DELETE FROM choices/i.test(sql))).toBe(false);
	});

	it("update can move the correct answer in either direction", async () => {
		const created = await createMcq(db as never, planets);

		const withCorrectAnswer = (correct: string) => ({
			name: planets.name,
			question: planets.question,
			choices: planets.choices.map((choice) => ({
				...choice,
				isCorrect: choice.label === correct,
			})),
		});

		const movedLater = await updateMcq(db as never, created.id, withCorrectAnswer("D"));

		expect(movedLater.choices.find((choice) => choice.isCorrect)?.label).toBe("D");

		// Moving the correct answer back to an earlier label is the case that
		// trips the one-correct-per-question index if the old flag is still set
		// when the new one is written.
		const movedEarlier = await updateMcq(db as never, created.id, withCorrectAnswer("A"));

		expect(movedEarlier.choices.find((choice) => choice.isCorrect)?.label).toBe("A");
		expect(db.choices.filter((choice) => choice.is_correct === 1)).toHaveLength(1);
	});

	it("update refreshes updated_at but leaves the author and creation time alone", async () => {
		const created = await createMcq(db as never, planets);

		const updated = await updateMcq(db as never, created.id, {
			name: "Renamed",
			question: planets.question,
			choices: planets.choices,
		});

		expect(updated.createdByUserId).toBe(created.createdByUserId);
		expect(updated.createdAt).toBe(created.createdAt);
		expect(updated.updatedAt).not.toBe(created.updatedAt);
	});

	it("update fails when the question does not exist", async () => {
		await expect(updateMcq(db as never, "missing-id", planets)).rejects.toBeInstanceOf(
			McqNotFoundError,
		);
	});

	it("delete removes the question and its choices, and fails for an unknown id", async () => {
		const created = await createMcq(db as never, planets);

		await deleteMcq(db as never, created.id);

		expect(db.mcqs).toHaveLength(0);
		expect(db.choices).toHaveLength(0);
		expect(await getMcq(db as never, created.id)).toBeNull();

		await expect(deleteMcq(db as never, created.id)).rejects.toBeInstanceOf(McqNotFoundError);
	});

	it("uses numbered SQL placeholders", async () => {
		const created = await createMcq(db as never, planets);
		await updateMcq(db as never, created.id, planets);
		await listMcqs(db as never);
		await deleteMcq(db as never, created.id);

		expect(db.preparedSql.length).toBeGreaterThan(0);
		for (const sql of db.preparedSql) {
			expect(sql).not.toMatch(/\?(?![0-9])/);
		}
		expect(db.preparedSql.some((sql) => /\?[0-9]/.test(sql))).toBe(true);
	});
});
