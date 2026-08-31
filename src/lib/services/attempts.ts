import { McqNotFoundError } from "@/lib/services/mcqs";

export class UnknownUserError extends Error {
	constructor(message = "User does not exist") {
		super(message);
		this.name = "UnknownUserError";
	}
}

export class IncorrectAnswerError extends Error {
	constructor(message = "Incorrect answer") {
		super(message);
		this.name = "IncorrectAnswerError";
	}
}

export class ChoiceNotOnMcqError extends Error {
	constructor(message = "Choice does not belong to this question") {
		super(message);
		this.name = "ChoiceNotOnMcqError";
	}
}

export type CreateAttemptInput = {
	mcqId: string;
	userId: string;
	choiceId: string;
};

export type Attempt = {
	id: string;
	mcqId: string;
	userId: string;
	choiceId: string;
	isCorrect: boolean;
	createdAt: string;
};

type AttemptRow = {
	id: string;
	mcq_id: string;
	user_id: string;
	choice_id: string;
	is_correct: number;
	created_at: string;
};

type ChoiceLookupRow = {
	id: string;
	mcq_id: string;
	is_correct: number;
};

const ATTEMPT_COLUMNS = "id, mcq_id, user_id, choice_id, is_correct, created_at";

function generateId(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

function isForeignKeyError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /FOREIGN KEY constraint failed/i.test(message);
}

function toAttempt(row: AttemptRow): Attempt {
	return {
		id: row.id,
		mcqId: row.mcq_id,
		userId: row.user_id,
		choiceId: row.choice_id,
		isCorrect: row.is_correct === 1,
		createdAt: row.created_at,
	};
}

async function queryRows<Row>(
	db: D1Database,
	sql: string,
	...values: unknown[]
): Promise<Row[]> {
	const statement = db.prepare(sql);
	const result = await (values.length > 0 ? statement.bind(...values) : statement).all();
	return (result.results ?? []) as Row[];
}

export async function createAttempt(
	db: D1Database,
	input: CreateAttemptInput,
): Promise<Attempt> {
	const mcqRows = await queryRows<{ id: string }>(
		db,
		`SELECT id FROM mcqs WHERE id = ?1`,
		input.mcqId,
	);
	if (!mcqRows[0]) {
		throw new McqNotFoundError();
	}

	const userRows = await queryRows<{ id: string }>(
		db,
		`SELECT id FROM users WHERE id = ?1`,
		input.userId,
	);
	if (!userRows[0]) {
		throw new UnknownUserError();
	}

	const choiceRows = await queryRows<ChoiceLookupRow>(
		db,
		`SELECT id, mcq_id, is_correct FROM choices WHERE id = ?1`,
		input.choiceId,
	);
	const choice = choiceRows[0];
	if (!choice || choice.mcq_id !== input.mcqId) {
		throw new ChoiceNotOnMcqError();
	}

	if (choice.is_correct !== 1) {
		throw new IncorrectAnswerError();
	}

	const id = generateId();

	try {
		await db
			.prepare(
				`INSERT INTO attempts (id, mcq_id, user_id, choice_id, is_correct) VALUES (?1, ?2, ?3, ?4, ?5)`,
			)
			.bind(id, input.mcqId, input.userId, input.choiceId, choice.is_correct)
			.run();
	} catch (error) {
		if (isForeignKeyError(error)) {
			throw new UnknownUserError();
		}
		throw error;
	}

	const createdRows = await queryRows<AttemptRow>(
		db,
		`SELECT ${ATTEMPT_COLUMNS} FROM attempts WHERE id = ?1`,
		id,
	);
	const created = createdRows[0];
	if (!created) {
		throw new Error("Failed to load created attempt");
	}

	return toAttempt(created);
}
