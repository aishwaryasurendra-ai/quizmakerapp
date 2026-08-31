import { beforeEach, describe, expect, it } from "vitest";

import {
	DuplicateUserError,
	UserNotFoundError,
	createUser,
	deleteUser,
	findUserByEmail,
	findUserByIdentifier,
	findUserByUsername,
	updateUser,
} from "@/lib/services/users";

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

function createMemoryDb() {
	const users: UserRow[] = [];
	const preparedSql: string[] = [];

	function uniqueConflict(username: string, email: string, exceptId?: string) {
		return users.some(
			(row) =>
				row.id !== exceptId && (row.username === username || row.email === email),
		);
	}

	function applyInsert(sql: string, bound: unknown[]) {
		const columnsMatch = sql.match(/INSERT INTO users\s*\(([^)]+)\)/i);
		if (!columnsMatch) {
			throw new Error(`Unsupported insert SQL: ${sql}`);
		}

		const columns = columnsMatch[1].split(",").map((part) => part.trim());
		const record: Record<string, string> = {};
		columns.forEach((column, index) => {
			record[column] = String(bound[index] ?? "");
		});

		if (uniqueConflict(record.username, record.email)) {
			throw new Error("UNIQUE constraint failed: users.username");
		}

		const now = "2026-08-26T00:00:00.000Z";
		users.push({
			id: record.id || `user-${users.length + 1}`,
			first_name: record.first_name,
			last_name: record.last_name,
			username: record.username,
			email: record.email,
			password_hash: record.password_hash,
			password_salt: record.password_salt,
			created_at: record.created_at || now,
			updated_at: record.updated_at || now,
		});
	}

	function applySelect(sql: string, bound: unknown[]): UserRow[] {
		if (/WHERE username = \?1 OR email = \?2/i.test(sql)) {
			const [username, email] = bound as string[];
			return users.filter((row) => row.username === username || row.email === email);
		}
		if (/WHERE username = \?1/i.test(sql)) {
			return users.filter((row) => row.username === bound[0]);
		}
		if (/WHERE email = \?1/i.test(sql)) {
			return users.filter((row) => row.email === bound[0]);
		}
		if (/WHERE id = \?1/i.test(sql)) {
			return users.filter((row) => row.id === bound[0]);
		}
		return [];
	}

	function applyUpdate(sql: string, bound: unknown[]) {
		const id = bound[bound.length - 1] as string;
		const index = users.findIndex((row) => row.id === id);
		if (index < 0) {
			return;
		}

		const next = { ...users[index] };
		const assignments = sql
			.match(/SET\s+(.+)\s+WHERE id = \?1/i)?.[1]
			.split(",")
			.map((part) => part.trim()) ?? [];

		// Support SET col = ?N ... WHERE id = ?last
		const setSql = sql.match(/SET\s+([\s\S]+)\s+WHERE/i)?.[1] ?? "";
		const setParts = setSql.split(",").map((part) => part.trim());
		setParts.forEach((part, i) => {
			const column = part.split("=")[0].trim();
			if (column === "updated_at") {
				next.updated_at = String(bound[i] ?? "2026-08-26T01:00:00.000Z");
				return;
			}
			(next as Record<string, string>)[column] = String(bound[i]);
		});

		if (uniqueConflict(next.username, next.email, next.id)) {
			throw new Error("UNIQUE constraint failed: users.username");
		}

		users[index] = next;
		void assignments;
	}

	function applyDelete(_sql: string, bound: unknown[]) {
		const id = bound[0] as string;
		const index = users.findIndex((row) => row.id === id);
		if (index >= 0) {
			users.splice(index, 1);
		}
	}

	const db = {
		users,
		preparedSql,
		prepare(sql: string) {
			preparedSql.push(sql);
			let bound: unknown[] = [];
			const statement = {
				bind(...values: unknown[]) {
					bound = values;
					return statement;
				},
				async all() {
					return { results: applySelect(sql, bound) };
				},
				async run() {
					if (/INSERT INTO users/i.test(sql)) {
						applyInsert(sql, bound);
					} else if (/UPDATE users/i.test(sql)) {
						applyUpdate(sql, bound);
					} else if (/DELETE FROM users/i.test(sql)) {
						applyDelete(sql, bound);
					}
					return { success: true, meta: { changes: 1 } };
				},
			};
			return statement;
		},
	};

	return db;
}

const ada = {
	firstName: "Ada",
	lastName: "Lovelace",
	username: "ada@school.edu",
	email: "ada@school.edu",
	passwordHash: "abc123hash",
};

describe("user service", () => {
	let db: ReturnType<typeof createMemoryDb>;

	beforeEach(() => {
		db = createMemoryDb();
	});

	it("create persists profile fields and the submitted hash, not plaintext, and stores a salt", async () => {
		const created = await createUser(db as never, ada);

		expect(created.firstName).toBe("Ada");
		expect(created.lastName).toBe("Lovelace");
		expect(created.username).toBe("ada@school.edu");
		expect(created.email).toBe("ada@school.edu");
		expect(created).not.toHaveProperty("passwordHash");
		expect(created).not.toHaveProperty("passwordSalt");

		expect(db.users).toHaveLength(1);
		expect(db.users[0].password_hash).toBe("abc123hash");
		expect(db.users[0].password_hash).not.toBe("password");
		expect(db.users[0].password_salt.length).toBeGreaterThan(0);
		expect(JSON.stringify(db.users)).not.toContain("plaintext-secret");
	});

	it("create allows username and email to be the same value", async () => {
		const created = await createUser(db as never, ada);
		expect(created.username).toBe(created.email);
	});

	it("create rejects a duplicate username", async () => {
		await createUser(db as never, ada);

		await expect(
			createUser(db as never, {
				...ada,
				email: "other@school.edu",
			}),
		).rejects.toBeInstanceOf(DuplicateUserError);
	});

	it("create rejects a duplicate email", async () => {
		await createUser(db as never, ada);

		await expect(
			createUser(db as never, {
				...ada,
				username: "other-ada",
			}),
		).rejects.toBeInstanceOf(DuplicateUserError);
	});

	it("update changes provided fields and fails when the id does not exist", async () => {
		const created = await createUser(db as never, ada);

		const updated = await updateUser(db as never, created.id, {
			firstName: "Augusta",
			lastName: "King",
		});

		expect(updated.firstName).toBe("Augusta");
		expect(updated.lastName).toBe("King");
		expect(updated.username).toBe(ada.username);
		expect(db.users[0].first_name).toBe("Augusta");

		await expect(
			updateUser(db as never, "missing-id", { firstName: "Nope" }),
		).rejects.toBeInstanceOf(UserNotFoundError);
	});

	it("delete removes the user and fails when the id does not exist", async () => {
		const created = await createUser(db as never, ada);
		await deleteUser(db as never, created.id);

		expect(db.users).toHaveLength(0);
		expect(await findUserByUsername(db as never, ada.username)).toBeNull();

		await expect(deleteUser(db as never, created.id)).rejects.toBeInstanceOf(
			UserNotFoundError,
		);
	});

	it("lookups by username, email, and identifier return the row; misses return null", async () => {
		const created = await createUser(db as never, {
			...ada,
			username: "ada",
			email: "ada@school.edu",
		});

		const byUsername = await findUserByUsername(db as never, "ada");
		const byEmail = await findUserByEmail(db as never, "ada@school.edu");
		const byUsernameIdent = await findUserByIdentifier(db as never, "ada");
		const byEmailIdent = await findUserByIdentifier(db as never, "ada@school.edu");

		expect(byUsername?.id).toBe(created.id);
		expect(byUsername?.passwordHash).toBe("abc123hash");
		expect(byEmail?.id).toBe(created.id);
		expect(byUsernameIdent?.id).toBe(created.id);
		expect(byEmailIdent?.id).toBe(created.id);

		expect(await findUserByUsername(db as never, "missing")).toBeNull();
		expect(await findUserByEmail(db as never, "missing@school.edu")).toBeNull();
		expect(await findUserByIdentifier(db as never, "missing")).toBeNull();
	});

	it("uses numbered SQL placeholders", async () => {
		await createUser(db as never, ada);

		expect(db.preparedSql.length).toBeGreaterThan(0);
		for (const sql of db.preparedSql) {
			expect(sql).not.toMatch(/\?[^0-9]/);
			expect(sql).toMatch(/\?[0-9]/);
		}
	});
});
