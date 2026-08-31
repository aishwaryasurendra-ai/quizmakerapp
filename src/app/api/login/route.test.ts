import { beforeEach, describe, expect, it, vi } from "vitest";

const findUserByIdentifier = vi.hoisted(() => vi.fn());
const getDb = vi.hoisted(() => vi.fn(async () => ({ tag: "db" })));

vi.mock("@/lib/db", () => ({
	getDb,
}));

vi.mock("@/lib/services/users", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/services/users")>();
	return {
		...actual,
		findUserByIdentifier,
	};
});

const storedUser = {
	id: "user-1",
	firstName: "Ada",
	lastName: "Lovelace",
	username: "ada",
	email: "ada@school.edu",
	passwordHash: "abc123hash",
	passwordSalt: "salt",
};

function post(body: unknown) {
	return new Request("http://localhost/api/login", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("POST /api/login", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		findUserByIdentifier.mockResolvedValue(storedUser);
	});

	it("returns 200 and a public user when identifier matches and hashes are equal", async () => {
		const { POST } = await import("./route");
		const response = await POST(
			post({ identifier: "ada", passwordHash: "abc123hash" }),
		);
		const json = await response.json();

		expect(response.status).toBe(200);
		expect(json).toEqual({
			id: "user-1",
			firstName: "Ada",
			lastName: "Lovelace",
			username: "ada",
			email: "ada@school.edu",
		});
		expect(json).not.toHaveProperty("passwordHash");
		expect(json).not.toHaveProperty("passwordSalt");
		expect(findUserByIdentifier).toHaveBeenCalledWith({ tag: "db" }, "ada");
	});

	it("returns 401 with the same generic message for unknown identifier and wrong hash", async () => {
		const { POST } = await import("./route");

		findUserByIdentifier.mockResolvedValueOnce(null);
		const unknown = await POST(
			post({ identifier: "missing", passwordHash: "abc123hash" }),
		);
		const unknownJson = await unknown.json();

		findUserByIdentifier.mockResolvedValueOnce(storedUser);
		const wrongHash = await POST(
			post({ identifier: "ada", passwordHash: "nope" }),
		);
		const wrongJson = await wrongHash.json();

		expect(unknown.status).toBe(401);
		expect(wrongHash.status).toBe(401);
		expect(unknownJson.error).toBe(wrongJson.error);
		expect(unknownJson.error).toMatch(/invalid/i);
	});

	it("returns 400 for invalid bodies", async () => {
		const { POST } = await import("./route");

		const missingIdentifier = await POST(post({ passwordHash: "abc123hash" }));
		const emptyHash = await POST(post({ identifier: "ada", passwordHash: "" }));

		expect(missingIdentifier.status).toBe(400);
		expect(emptyHash.status).toBe(400);
		expect(findUserByIdentifier).not.toHaveBeenCalled();
	});
});
