import { beforeEach, describe, expect, it, vi } from "vitest";

import { DuplicateUserError } from "@/lib/services/users";

const createUser = vi.hoisted(() => vi.fn());
const getDb = vi.hoisted(() => vi.fn(async () => ({ tag: "db" })));

vi.mock("@/lib/db", () => ({
	getDb,
}));

vi.mock("@/lib/services/users", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/services/users")>();
	return {
		...actual,
		createUser,
	};
});

const publicUser = {
	id: "user-1",
	firstName: "Ada",
	lastName: "Lovelace",
	username: "ada@school.edu",
	email: "ada@school.edu",
};

const validBody = {
	firstName: "Ada",
	lastName: "Lovelace",
	username: "ada@school.edu",
	email: "ada@school.edu",
	passwordHash: "abc123hash",
};

function post(body: unknown) {
	return new Request("http://localhost/api/register", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

describe("POST /api/register", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		createUser.mockResolvedValue(publicUser);
	});

	it("returns 201 with a public user and calls user-service create", async () => {
		const { POST } = await import("./route");
		const response = await POST(post(validBody));
		const json = await response.json();

		expect(response.status).toBe(201);
		expect(json).toEqual(publicUser);
		expect(json).not.toHaveProperty("passwordHash");
		expect(json).not.toHaveProperty("passwordSalt");
		expect(createUser).toHaveBeenCalledWith(
			{ tag: "db" },
			{
				firstName: "Ada",
				lastName: "Lovelace",
				username: "ada@school.edu",
				email: "ada@school.edu",
				passwordHash: "abc123hash",
			},
		);
	});

	it("allows username equal to email", async () => {
		const { POST } = await import("./route");
		const response = await POST(post(validBody));

		expect(response.status).toBe(201);
		expect(createUser).toHaveBeenCalled();
	});

	it("returns 400 for missing fields, invalid email, or empty hash", async () => {
		const { POST } = await import("./route");

		const missing = await POST(post({ ...validBody, firstName: "" }));
		expect(missing.status).toBe(400);

		const invalidEmail = await POST(post({ ...validBody, email: "not-an-email" }));
		expect(invalidEmail.status).toBe(400);

		const emptyHash = await POST(post({ ...validBody, passwordHash: "" }));
		expect(emptyHash.status).toBe(400);

		expect(createUser).not.toHaveBeenCalled();
	});

	it("returns 409 when the service reports a duplicate username or email", async () => {
		createUser.mockRejectedValue(new DuplicateUserError());
		const { POST } = await import("./route");
		const response = await POST(post(validBody));
		const json = await response.json();

		expect(response.status).toBe(409);
		expect(json.error).toMatch(/already/i);
	});

	it("returns 500 on unexpected service errors", async () => {
		createUser.mockRejectedValue(new Error("d1 down"));
		const { POST } = await import("./route");
		const response = await POST(post(validBody));

		expect(response.status).toBe(500);
	});
});
