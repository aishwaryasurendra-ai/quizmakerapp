export class DuplicateUserError extends Error {
	constructor(message = "Username or email already taken") {
		super(message);
		this.name = "DuplicateUserError";
	}
}

export class UserNotFoundError extends Error {
	constructor(message = "User not found") {
		super(message);
		this.name = "UserNotFoundError";
	}
}

export type CreateUserInput = {
	firstName: string;
	lastName: string;
	username: string;
	email: string;
	passwordHash: string;
};

export type UpdateUserInput = {
	firstName?: string;
	lastName?: string;
	username?: string;
	email?: string;
	passwordHash?: string;
};

export type PublicUser = {
	id: string;
	firstName: string;
	lastName: string;
	username: string;
	email: string;
};

export type UserRecord = PublicUser & {
	passwordHash: string;
	passwordSalt: string;
};

type UserRow = {
	id: string;
	first_name: string;
	last_name: string;
	username: string;
	email: string;
	password_hash: string;
	password_salt: string;
	created_at: string;
	updated_at: string;
};

function isUniqueConstraintError(error: unknown): boolean {
	const message = error instanceof Error ? error.message : String(error);
	return /UNIQUE constraint failed/i.test(message);
}

function generateId(): string {
	return crypto.randomUUID().replaceAll("-", "");
}

function generateSalt(): string {
	const bytes = new Uint8Array(16);
	crypto.getRandomValues(bytes);
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toPublicUser(row: UserRow): PublicUser {
	return {
		id: row.id,
		firstName: row.first_name,
		lastName: row.last_name,
		username: row.username,
		email: row.email,
	};
}

function toUserRecord(row: UserRow): UserRecord {
	return {
		...toPublicUser(row),
		passwordHash: row.password_hash,
		passwordSalt: row.password_salt,
	};
}

async function queryRows(
	db: D1Database,
	sql: string,
	...values: unknown[]
): Promise<UserRow[]> {
	const result = await db.prepare(sql).bind(...values).all();
	return (result.results ?? []) as UserRow[];
}

async function findRowById(db: D1Database, id: string): Promise<UserRow | null> {
	const rows = await queryRows(
		db,
		`SELECT id, first_name, last_name, username, email, password_hash, password_salt, created_at, updated_at
     FROM users WHERE id = ?1`,
		id,
	);
	return rows[0] ?? null;
}

export async function findUserByUsername(
	db: D1Database,
	username: string,
): Promise<UserRecord | null> {
	const rows = await queryRows(
		db,
		`SELECT id, first_name, last_name, username, email, password_hash, password_salt, created_at, updated_at
     FROM users WHERE username = ?1`,
		username,
	);
	return rows[0] ? toUserRecord(rows[0]) : null;
}

export async function findUserByEmail(
	db: D1Database,
	email: string,
): Promise<UserRecord | null> {
	const rows = await queryRows(
		db,
		`SELECT id, first_name, last_name, username, email, password_hash, password_salt, created_at, updated_at
     FROM users WHERE email = ?1`,
		email,
	);
	return rows[0] ? toUserRecord(rows[0]) : null;
}

export async function findUserByIdentifier(
	db: D1Database,
	identifier: string,
): Promise<UserRecord | null> {
	const rows = await queryRows(
		db,
		`SELECT id, first_name, last_name, username, email, password_hash, password_salt, created_at, updated_at
     FROM users WHERE username = ?1 OR email = ?2`,
		identifier,
		identifier,
	);
	return rows[0] ? toUserRecord(rows[0]) : null;
}

export async function createUser(
	db: D1Database,
	input: CreateUserInput,
): Promise<PublicUser> {
	const [existingUsername, existingEmail] = await Promise.all([
		findUserByUsername(db, input.username),
		findUserByEmail(db, input.email),
	]);

	if (existingUsername || existingEmail) {
		throw new DuplicateUserError();
	}

	const id = generateId();
	const salt = generateSalt();

	try {
		await db
			.prepare(
				`INSERT INTO users (id, first_name, last_name, username, email, password_hash, password_salt)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`,
			)
			.bind(
				id,
				input.firstName,
				input.lastName,
				input.username,
				input.email,
				input.passwordHash,
				salt,
			)
			.run();
	} catch (error) {
		if (isUniqueConstraintError(error)) {
			throw new DuplicateUserError();
		}
		throw error;
	}

	const created = await findRowById(db, id);
	if (!created) {
		throw new Error("Failed to load created user");
	}

	return toPublicUser(created);
}

export async function updateUser(
	db: D1Database,
	id: string,
	patch: UpdateUserInput,
): Promise<PublicUser> {
	const existing = await findRowById(db, id);
	if (!existing) {
		throw new UserNotFoundError();
	}

	const next = {
		firstName: patch.firstName ?? existing.first_name,
		lastName: patch.lastName ?? existing.last_name,
		username: patch.username ?? existing.username,
		email: patch.email ?? existing.email,
		passwordHash: patch.passwordHash ?? existing.password_hash,
	};

	if (next.username !== existing.username) {
		const taken = await findUserByUsername(db, next.username);
		if (taken) {
			throw new DuplicateUserError();
		}
	}

	if (next.email !== existing.email) {
		const taken = await findUserByEmail(db, next.email);
		if (taken) {
			throw new DuplicateUserError();
		}
	}

	const updatedAt = new Date().toISOString();

	try {
		await db
			.prepare(
				`UPDATE users SET first_name = ?1, last_name = ?2, username = ?3, email = ?4, password_hash = ?5, updated_at = ?6 WHERE id = ?7`,
			)
			.bind(
				next.firstName,
				next.lastName,
				next.username,
				next.email,
				next.passwordHash,
				updatedAt,
				id,
			)
			.run();
	} catch (error) {
		if (isUniqueConstraintError(error)) {
			throw new DuplicateUserError();
		}
		throw error;
	}

	const updated = await findRowById(db, id);
	if (!updated) {
		throw new UserNotFoundError();
	}

	return toPublicUser(updated);
}

export async function deleteUser(db: D1Database, id: string): Promise<void> {
	const existing = await findRowById(db, id);
	if (!existing) {
		throw new UserNotFoundError();
	}

	await db.prepare(`DELETE FROM users WHERE id = ?1`).bind(id).run();
}

export function toPublicUserFromRecord(user: UserRecord): PublicUser {
	return {
		id: user.id,
		firstName: user.firstName,
		lastName: user.lastName,
		username: user.username,
		email: user.email,
	};
}

export function passwordHashesEqual(stored: string, submitted: string): boolean {
	if (stored.length !== submitted.length) {
		return false;
	}

	const encoder = new TextEncoder();
	const left = encoder.encode(stored);
	const right = encoder.encode(submitted);
	let diff = 0;
	for (let index = 0; index < left.length; index += 1) {
		diff |= left[index] ^ right[index];
	}
	return diff === 0;
}
