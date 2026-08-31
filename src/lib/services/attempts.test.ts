import { beforeEach, describe, expect, it } from "vitest";

import { McqNotFoundError } from "@/lib/services/mcqs";
import {
	ChoiceNotOnMcqError,
	IncorrectAnswerError,
	UnknownUserError,
	createAttempt,
} from "@/lib/services/attempts";

type Statement = { sql: string; bound: unknown[] };

type UserRow = { id: string };
type McqRow = { id: string };
type ChoiceRow = { id: string; mcq_id: string; is_correct: number };
type AttemptRow = {
	id: string;
	mcq_id: string;
	user_id: string;
	choice_id: string;
	is_correct: number;
	created_at: string;
};

const AUTHOR = "user-1";
const ATTEMPTER = "user-2";
const MCQ_ID = "mcq-1";
const OTHER_MCQ_ID = "mcq-2";

function createMemoryDb() {
	const users: UserRow[] = [{ id: AUTHOR }, { id: ATTEMPTER }];
	const mcqs: McqRow[] = [{ id: MCQ_ID }, { id: OTHER_MCQ_ID }];
	const choices: ChoiceRow[] = [
		{ id: "c-a", mcq_id: MCQ_ID, is_correct: 1 },
		{ id: "c-b", mcq_id: MCQ_ID, is_correct: 0 },
		{ id: "c-c", mcq_id: MCQ_ID, is_correct: 0 },
		{ id: "c-d", mcq_id: MCQ_ID, is_correct: 0 },
		{ id: "other-a", mcq_id: OTHER_MCQ_ID, is_correct: 1 },
	];
	const attempts: AttemptRow[] = [];
	const preparedSql: string[] = [];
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

	function applyStatement({ sql, bound }: Statement) {
		if (/^\s*INSERT INTO attempts/i.test(sql)) {
			const record = boundColumns(sql, "attempts", bound);
			const userId = String(record.user_id);
			const mcqId = String(record.mcq_id);
			const choiceId = String(record.choice_id);

			if (!users.some((row) => row.id === userId)) {
				throw new Error("FOREIGN KEY constraint failed");
			}
			if (!mcqs.some((row) => row.id === mcqId)) {
				throw new Error("FOREIGN KEY constraint failed");
			}
			if (!choices.some((row) => row.id === choiceId)) {
				throw new Error("FOREIGN KEY constraint failed");
			}

			attempts.push({
				id: String(record.id),
				mcq_id: mcqId,
				user_id: userId,
				choice_id: choiceId,
				is_correct: Number(record.is_correct),
				created_at: nextTimestamp(),
			});
			return;
		}

		throw new Error(`Unsupported SQL: ${sql}`);
	}

	function applySelect({ sql, bound }: Statement): unknown[] {
		if (/FROM users/i.test(sql)) {
			return users.filter((row) => row.id === bound[0]);
		}
		if (/FROM mcqs/i.test(sql)) {
			return mcqs.filter((row) => row.id === bound[0]);
		}
		if (/FROM choices/i.test(sql)) {
			return choices.filter((row) => row.id === bound[0]);
		}
		if (/FROM attempts/i.test(sql)) {
			return attempts.filter((row) => row.id === bound[0]);
		}
		return [];
	}

	const db = {
		attempts,
		preparedSql,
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
	};

	return db;
}

describe("attempt service", () => {
	let db: ReturnType<typeof createMemoryDb>;

	beforeEach(() => {
		db = createMemoryDb();
	});

	it("createAttempt inserts one row with is_correct copied from the choice", async () => {
		const created = await createAttempt(db as never, {
			mcqId: MCQ_ID,
			userId: ATTEMPTER,
			choiceId: "c-a",
		});

		expect(created.mcqId).toBe(MCQ_ID);
		expect(created.userId).toBe(ATTEMPTER);
		expect(created.choiceId).toBe("c-a");
		expect(created.isCorrect).toBe(true);
		expect(created.id).toBeTruthy();
		expect(created.createdAt).toBeTruthy();
		expect(db.attempts).toHaveLength(1);
		expect(db.attempts[0].is_correct).toBe(1);
	});

	it("throws when the user, MCQ, or choice is missing or the choice is on a different MCQ", async () => {
		await expect(
			createAttempt(db as never, { mcqId: MCQ_ID, userId: "ghost", choiceId: "c-a" }),
		).rejects.toBeInstanceOf(UnknownUserError);

		await expect(
			createAttempt(db as never, { mcqId: "missing", userId: ATTEMPTER, choiceId: "c-a" }),
		).rejects.toBeInstanceOf(McqNotFoundError);

		await expect(
			createAttempt(db as never, { mcqId: MCQ_ID, userId: ATTEMPTER, choiceId: "missing" }),
		).rejects.toBeInstanceOf(ChoiceNotOnMcqError);

		await expect(
			createAttempt(db as never, { mcqId: MCQ_ID, userId: ATTEMPTER, choiceId: "other-a" }),
		).rejects.toBeInstanceOf(ChoiceNotOnMcqError);

		expect(db.attempts).toHaveLength(0);
	});

	it("throws IncorrectAnswerError when the choice is not the correct one, and writes no row", async () => {
		await expect(
			createAttempt(db as never, { mcqId: MCQ_ID, userId: ATTEMPTER, choiceId: "c-b" }),
		).rejects.toBeInstanceOf(IncorrectAnswerError);

		expect(db.attempts).toHaveLength(0);
	});

	it("uses numbered SQL placeholders", async () => {
		await createAttempt(db as never, {
			mcqId: MCQ_ID,
			userId: ATTEMPTER,
			choiceId: "c-a",
		});

		expect(db.preparedSql.length).toBeGreaterThan(0);
		for (const sql of db.preparedSql) {
			expect(sql).not.toMatch(/\?(?![0-9])/);
		}
		expect(db.preparedSql.some((sql) => /\?[0-9]/.test(sql))).toBe(true);
	});
});
