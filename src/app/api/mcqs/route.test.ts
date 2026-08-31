import { beforeEach, describe, expect, it, vi } from "vitest";

import { UnknownAuthorError } from "@/lib/services/mcqs";

const listMcqs = vi.hoisted(() => vi.fn());
const createMcq = vi.hoisted(() => vi.fn());
const getDb = vi.hoisted(() => vi.fn(async () => ({ tag: "db" })));

vi.mock("@/lib/db", () => ({
	getDb,
}));

vi.mock("@/lib/services/mcqs", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/services/mcqs")>();
	return {
		...actual,
		listMcqs,
		createMcq,
	};
});

const planets = {
	id: "mcq-1",
	name: "Inner planets",
	question: "Which planet is closest to the Sun?",
	createdByUserId: "user-1",
	createdAt: "2026-08-31T00:00:01.000Z",
	updatedAt: "2026-08-31T00:00:01.000Z",
	choices: [
		{ id: "c-a", label: "A", body: "Mercury", isCorrect: true },
		{ id: "c-b", label: "B", body: "Venus", isCorrect: false },
		{ id: "c-c", label: "C", body: "Earth", isCorrect: false },
		{ id: "c-d", label: "D", body: "Mars", isCorrect: false },
	],
};

const validBody = {
	name: "Inner planets",
	question: "Which planet is closest to the Sun?",
	createdByUserId: "user-1",
	choices: [
		{ label: "A", body: "Mercury", isCorrect: true },
		{ label: "B", body: "Venus", isCorrect: false },
		{ label: "C", body: "Earth", isCorrect: false },
		{ label: "D", body: "Mars", isCorrect: false },
	],
};

function post(body: unknown) {
	return new Request("http://localhost/api/mcqs", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

describe("GET /api/mcqs", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		listMcqs.mockResolvedValue([]);
	});

	it("returns 200 with the service list, and an empty array when the bank is empty", async () => {
		const { GET } = await import("./route");

		const empty = await GET();
		expect(empty.status).toBe(200);
		expect(await empty.json()).toEqual({ mcqs: [] });

		listMcqs.mockResolvedValueOnce([planets]);
		const listed = await GET();
		expect(listed.status).toBe(200);
		expect(await listed.json()).toEqual({ mcqs: [planets] });
		expect(listMcqs).toHaveBeenCalledWith({ tag: "db" });
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		listMcqs.mockRejectedValue(new Error("d1 down"));
		const { GET } = await import("./route");
		const response = await GET();
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});

describe("POST /api/mcqs", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		createMcq.mockResolvedValue(planets);
	});

	it("returns 201 with the created MCQ and calls the service once", async () => {
		const { POST } = await import("./route");
		const response = await POST(post(validBody));
		const json = await response.json();

		expect(response.status).toBe(201);
		expect(json).toEqual(planets);
		expect(createMcq).toHaveBeenCalledTimes(1);
		expect(createMcq).toHaveBeenCalledWith({ tag: "db" }, {
			name: "Inner planets",
			question: "Which planet is closest to the Sun?",
			createdByUserId: "user-1",
			choices: validBody.choices,
		});
	});

	it("returns 400 for a missing name or question", async () => {
		const { POST } = await import("./route");

		const missingName = await POST(post({ ...validBody, name: "" }));
		const missingQuestion = await POST(post({ ...validBody, question: "   " }));

		expect(missingName.status).toBe(400);
		expect(missingQuestion.status).toBe(400);
		expect(createMcq).not.toHaveBeenCalled();
	});

	it("returns 400 for three choices, five choices, a duplicate label, or a blank choice body", async () => {
		const { POST } = await import("./route");

		const three = await POST(post({ ...validBody, choices: validBody.choices.slice(0, 3) }));
		const five = await POST(
			post({
				...validBody,
				choices: [...validBody.choices, { label: "E", body: "Jupiter", isCorrect: false }],
			}),
		);
		const duplicate = await POST(
			post({
				...validBody,
				choices: [
					{ label: "A", body: "Mercury", isCorrect: true },
					{ label: "A", body: "Venus", isCorrect: false },
					{ label: "C", body: "Earth", isCorrect: false },
					{ label: "D", body: "Mars", isCorrect: false },
				],
			}),
		);
		const blankBody = await POST(
			post({
				...validBody,
				choices: validBody.choices.map((choice, index) =>
					index === 1 ? { ...choice, body: "  " } : choice,
				),
			}),
		);

		expect(three.status).toBe(400);
		expect(five.status).toBe(400);
		expect(duplicate.status).toBe(400);
		expect(blankBody.status).toBe(400);
		expect(createMcq).not.toHaveBeenCalled();
	});

	it("returns 400 when no choice is correct, and when two are", async () => {
		const { POST } = await import("./route");

		const none = await POST(
			post({
				...validBody,
				choices: validBody.choices.map((choice) => ({ ...choice, isCorrect: false })),
			}),
		);
		const two = await POST(
			post({
				...validBody,
				choices: validBody.choices.map((choice, index) => ({
					...choice,
					isCorrect: index < 2,
				})),
			}),
		);

		expect(none.status).toBe(400);
		expect(two.status).toBe(400);
		expect(createMcq).not.toHaveBeenCalled();
	});

	it("returns 400 when createdByUserId is missing or unknown", async () => {
		const { POST } = await import("./route");

		const missing = await POST(post({ ...validBody, createdByUserId: "" }));
		expect(missing.status).toBe(400);
		expect(createMcq).not.toHaveBeenCalled();

		createMcq.mockRejectedValueOnce(new UnknownAuthorError());
		const unknown = await POST(post(validBody));
		expect(unknown.status).toBe(400);
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		createMcq.mockRejectedValue(new Error("d1 down"));
		const { POST } = await import("./route");
		const response = await POST(post(validBody));
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});
