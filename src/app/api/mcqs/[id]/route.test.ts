import { beforeEach, describe, expect, it, vi } from "vitest";

import { McqNotFoundError } from "@/lib/services/mcqs";

const getMcq = vi.hoisted(() => vi.fn());
const updateMcq = vi.hoisted(() => vi.fn());
const deleteMcq = vi.hoisted(() => vi.fn());
const getDb = vi.hoisted(() => vi.fn(async () => ({ tag: "db" })));

vi.mock("@/lib/db", () => ({
	getDb,
}));

vi.mock("@/lib/services/mcqs", async (importOriginal) => {
	const actual = await importOriginal<typeof import("@/lib/services/mcqs")>();
	return {
		...actual,
		getMcq,
		updateMcq,
		deleteMcq,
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
	name: "Inner planets, revised",
	question: "Which planet orbits closest to the Sun?",
	choices: [
		{ label: "A", body: "Mercury", isCorrect: true },
		{ label: "B", body: "Venus", isCorrect: false },
		{ label: "C", body: "Earth", isCorrect: false },
		{ label: "D", body: "Jupiter", isCorrect: false },
	],
};

function context(id: string) {
	return { params: Promise.resolve({ id }) };
}

function put(body: unknown) {
	return new Request("http://localhost/api/mcqs/mcq-1", {
		method: "PUT",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

describe("GET /api/mcqs/[id]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getMcq.mockResolvedValue(planets);
	});

	it("returns 200 with choices, and 404 for an unknown id", async () => {
		const { GET } = await import("./route");

		const found = await GET(new Request("http://localhost/api/mcqs/mcq-1"), context("mcq-1"));
		expect(found.status).toBe(200);
		expect(await found.json()).toEqual(planets);
		expect(getMcq).toHaveBeenCalledWith({ tag: "db" }, "mcq-1");

		getMcq.mockResolvedValueOnce(null);
		const missing = await GET(
			new Request("http://localhost/api/mcqs/missing"),
			context("missing"),
		);
		expect(missing.status).toBe(404);
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		getMcq.mockRejectedValue(new Error("d1 down"));
		const { GET } = await import("./route");
		const response = await GET(
			new Request("http://localhost/api/mcqs/mcq-1"),
			context("mcq-1"),
		);
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});

describe("PUT /api/mcqs/[id]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		updateMcq.mockResolvedValue({ ...planets, ...validBody, updatedAt: "2026-08-31T01:00:00.000Z" });
	});

	it("returns 200, 400 for invalid bodies, and 404 for an unknown id", async () => {
		const { PUT } = await import("./route");

		const ok = await PUT(put(validBody), context("mcq-1"));
		expect(ok.status).toBe(200);
		expect(updateMcq).toHaveBeenCalledWith({ tag: "db" }, "mcq-1", {
			name: "Inner planets, revised",
			question: "Which planet orbits closest to the Sun?",
			choices: validBody.choices,
		});

		const invalid = await PUT(put({ ...validBody, name: "" }), context("mcq-1"));
		expect(invalid.status).toBe(400);

		updateMcq.mockRejectedValueOnce(new McqNotFoundError());
		const missing = await PUT(put(validBody), context("missing"));
		expect(missing.status).toBe(404);
	});

	it("ignores a createdByUserId in the body and does not pass it to the service", async () => {
		const { PUT } = await import("./route");
		await PUT(put({ ...validBody, createdByUserId: "attacker" }), context("mcq-1"));

		expect(updateMcq).toHaveBeenCalledTimes(1);
		const [, , input] = updateMcq.mock.calls[0];
		expect(input).not.toHaveProperty("createdByUserId");
		expect(input).toEqual({
			name: "Inner planets, revised",
			question: "Which planet orbits closest to the Sun?",
			choices: validBody.choices,
		});
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		updateMcq.mockRejectedValue(new Error("d1 down"));
		const { PUT } = await import("./route");
		const response = await PUT(put(validBody), context("mcq-1"));
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});

describe("DELETE /api/mcqs/[id]", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		deleteMcq.mockResolvedValue(undefined);
	});

	it("returns 200 { ok: true }, and 404 for an unknown id", async () => {
		const { DELETE } = await import("./route");

		const removed = await DELETE(
			new Request("http://localhost/api/mcqs/mcq-1", { method: "DELETE" }),
			context("mcq-1"),
		);
		expect(removed.status).toBe(200);
		expect(await removed.json()).toEqual({ ok: true });
		expect(deleteMcq).toHaveBeenCalledWith({ tag: "db" }, "mcq-1");

		deleteMcq.mockRejectedValueOnce(new McqNotFoundError());
		const missing = await DELETE(
			new Request("http://localhost/api/mcqs/missing", { method: "DELETE" }),
			context("missing"),
		);
		expect(missing.status).toBe(404);
	});

	it("returns 500 on unexpected service errors and does not leak the message", async () => {
		deleteMcq.mockRejectedValue(new Error("d1 down"));
		const { DELETE } = await import("./route");
		const response = await DELETE(
			new Request("http://localhost/api/mcqs/mcq-1", { method: "DELETE" }),
			context("mcq-1"),
		);
		const json = await response.json();

		expect(response.status).toBe(500);
		expect(JSON.stringify(json)).not.toContain("d1 down");
	});
});
