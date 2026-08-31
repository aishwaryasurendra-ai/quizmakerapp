export class McqNotFoundError extends Error {
	constructor(message = "Question not found") {
		super(message);
		this.name = "McqNotFoundError";
	}
}

export class UnknownAuthorError extends Error {
	constructor(message = "Author does not exist") {
		super(message);
		this.name = "UnknownAuthorError";
	}
}

export const CHOICE_LABELS = ["A", "B", "C", "D"] as const;

export type ChoiceLabel = (typeof CHOICE_LABELS)[number];

export type ChoiceInput = {
	label: ChoiceLabel;
	body: string;
	isCorrect: boolean;
};

export type Choice = ChoiceInput & { id: string };

export type CreateMcqInput = {
	name: string;
	question: string;
	createdByUserId: string;
	choices: ChoiceInput[];
};

export type UpdateMcqInput = {
	name: string;
	question: string;
	choices: ChoiceInput[];
};

export type Mcq = {
	id: string;
	name: string;
	question: string;
	createdByUserId: string;
	createdAt: string;
	updatedAt: string;
	choices: Choice[];
};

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
	label: ChoiceLabel;
	body: string;
	is_correct: number;
};

const MCQ_COLUMNS = "id, name, question, created_by_user_id, created_at, updated_at";
const CHOICE_COLUMNS = "id, mcq_id, label, body, is_correct";

function generateId(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

function isForeignKeyError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /FOREIGN KEY constraint failed/i.test(message);
}

function toChoice(row: ChoiceRow): Choice {
	return {
		id: row.id,
		label: row.label,
		body: row.body,
		isCorrect: row.is_correct === 1,
	};
}

function byLabel(left: Choice, right: Choice): number {
	return CHOICE_LABELS.indexOf(left.label) - CHOICE_LABELS.indexOf(right.label);
}

function toMcq(row: McqRow, choices: Choice[]): Mcq {
	return {
		id: row.id,
		name: row.name,
		question: row.question,
		createdByUserId: row.created_by_user_id,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
		choices: [...choices].sort(byLabel),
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

async function findMcqRow(db: D1Database, id: string): Promise<McqRow | null> {
	const rows = await queryRows<McqRow>(
		db,
		`SELECT ${MCQ_COLUMNS} FROM mcqs WHERE id = ?1`,
		id,
	);
	return rows[0] ?? null;
}

export async function listMcqs(db: D1Database): Promise<Mcq[]> {
	const mcqRows = await queryRows<McqRow>(
		db,
		`SELECT ${MCQ_COLUMNS} FROM mcqs ORDER BY created_at DESC, id DESC`,
	);

	if (mcqRows.length === 0) {
		return [];
	}

	const placeholders = mcqRows.map((_, index) => `?${index + 1}`).join(", ");
	const choiceRows = await queryRows<ChoiceRow>(
		db,
		`SELECT ${CHOICE_COLUMNS} FROM choices WHERE mcq_id IN (${placeholders}) ORDER BY mcq_id, label`,
		...mcqRows.map((row) => row.id),
	);

	const choicesByMcq = new Map<string, Choice[]>();
	for (const row of choiceRows) {
		const existing = choicesByMcq.get(row.mcq_id) ?? [];
		existing.push(toChoice(row));
		choicesByMcq.set(row.mcq_id, existing);
	}

	return mcqRows.map((row) => toMcq(row, choicesByMcq.get(row.id) ?? []));
}

export async function getMcq(db: D1Database, id: string): Promise<Mcq | null> {
	const row = await findMcqRow(db, id);
	if (!row) {
		return null;
	}

	const choiceRows = await queryRows<ChoiceRow>(
		db,
		`SELECT ${CHOICE_COLUMNS} FROM choices WHERE mcq_id = ?1 ORDER BY label`,
		id,
	);

	return toMcq(row, choiceRows.map(toChoice));
}

export async function createMcq(db: D1Database, input: CreateMcqInput): Promise<Mcq> {
	const id = generateId();

	const statements = [
		db
			.prepare(
				`INSERT INTO mcqs (id, name, question, created_by_user_id) VALUES (?1, ?2, ?3, ?4)`,
			)
			.bind(id, input.name, input.question, input.createdByUserId),
		...input.choices.map((choice) =>
			db
				.prepare(
					`INSERT INTO choices (id, mcq_id, label, body, is_correct) VALUES (?1, ?2, ?3, ?4, ?5)`,
				)
				.bind(generateId(), id, choice.label, choice.body, choice.isCorrect ? 1 : 0),
		),
	];

	try {
		await db.batch(statements);
	} catch (error) {
		if (isForeignKeyError(error)) {
			throw new UnknownAuthorError();
		}
		throw error;
	}

	const created = await getMcq(db, id);
	if (!created) {
		throw new Error("Failed to load created question");
	}

	return created;
}

export async function updateMcq(
	db: D1Database,
	id: string,
	input: UpdateMcqInput,
): Promise<Mcq> {
	const existing = await findMcqRow(db, id);
	if (!existing) {
		throw new McqNotFoundError();
	}

	const updatedAt = new Date().toISOString();

	// Choice rows are edited in place rather than replaced so that any attempts
	// already pointing at them survive the edit. Clearing every correct flag
	// first keeps the one-correct-answer index satisfied while the correct
	// answer moves from one label to another.
	const statements = [
		db
			.prepare(`UPDATE mcqs SET name = ?1, question = ?2, updated_at = ?3 WHERE id = ?4`)
			.bind(input.name, input.question, updatedAt, id),
		db.prepare(`UPDATE choices SET is_correct = 0 WHERE mcq_id = ?1`).bind(id),
		...input.choices.map((choice) =>
			db
				.prepare(
					`UPDATE choices SET body = ?1, is_correct = ?2 WHERE mcq_id = ?3 AND label = ?4`,
				)
				.bind(choice.body, choice.isCorrect ? 1 : 0, id, choice.label),
		),
	];

	await db.batch(statements);

	const updated = await getMcq(db, id);
	if (!updated) {
		throw new McqNotFoundError();
	}

	return updated;
}

export async function deleteMcq(db: D1Database, id: string): Promise<void> {
	const existing = await findMcqRow(db, id);
	if (!existing) {
		throw new McqNotFoundError();
	}

	await db.prepare(`DELETE FROM mcqs WHERE id = ?1`).bind(id).run();
}
