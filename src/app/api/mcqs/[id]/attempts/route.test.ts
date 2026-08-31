import { beforeEach, describe, expect, it, vi } from "vitest";

import { McqNotFoundError } from "@/lib/services/mcqs";
import { IncorrectAnswerError } from "@/lib/services/attempts";

const createAttempt = vi.hoisted(() => vi.fn());
const getDb = vi.hoisted(() => vi.fn(async () => ({ tag: "db" })));

vi.mock("@/lib/db", () => ({
	getDb,
}));

vi.mock("@/lib/services/attempts", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/services/attempts")>();
	return {
		...actual,
		createAttempt,
	};
});

const recorded = {
	id: "att-1",
	mcqId: "mcq-1",
	userId: "user-2",
	choiceId: "c-a",
	isCorrect: true,
	createdAt: "2026-08-31T00:00:01.000Z",
};

function context(id: string) {
	return { params: Promise.resolve({ id }) };
}

function post(body: unknown) {
	return new Request("http://localhost/api/mcqs/mcq-1/attempts", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("POST /api/mcqs/[id]/attempts", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		createAttempt.mockResolvedValue(recorded);
	});

	it("returns 201 with the attempt", async () => {
		const { POST } = await import("./route");
		const response = await POST(post({ choiceId: "c-a", userId: "user-2" }), context("mcq-1"));

		expect(response.status).toBe(201);
		expect(await response.json()).toEqual(recorded);
		expect(createAttempt).toHaveBeenCalledWith({ tag: "db" }, {
			mcqId: "mcq-1",
			userId: "user-2",
			choiceId: "c-a",
		});
	});

	it("returns 400 for an incorrect choice with the message Incorrect answer", async () => {
		createAttempt.mockRejectedValueOnce(new IncorrectAnswerError());
		const { POST } = await import("./route");
		const response = await POST(post({ choiceId: "c-b", userId: "user-2" }), context("mcq-1"));
		const json = await response.json();

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: "Incorrect answer" });
	});

	it("returns 404 for an unknown MCQ", async () => {
		createAttempt.mockRejectedValueOnce(new McqNotFoundError());
		const { POST } = await import("./route");
		const response = await POST(
			post({ choiceId: "c-a", userId: "user-2" }),
			context("missing"),
		);

		expect(response.status).toBe(404);
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		createAttempt.mockRejectedValueOnce(new Error("d1 down"));
		const { POST } = await import("./route");
		const response = await POST(post({ choiceId: "c-a", userId: "user-2" }), context("mcq-1"));
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});
