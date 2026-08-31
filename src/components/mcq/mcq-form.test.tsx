import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { setCurrentUserId } from "@/lib/current-user";
import { McqEditPage } from "@/components/mcq/mcq-edit-page";
import { McqNewPage } from "@/components/mcq/mcq-new-page";

const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push, replace }),
}));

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

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input.toString();
		return handler(url, init);
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

async function fillValidCreate(user: ReturnType<typeof userEvent.setup>) {
	await user.type(screen.getByLabelText(/^name$/i), "Inner planets");
	await user.type(screen.getByLabelText(/^question$/i), "Which planet is closest to the Sun?");
	await user.type(screen.getByLabelText(/choice a/i), "Mercury");
	await user.type(screen.getByLabelText(/choice b/i), "Venus");
	await user.type(screen.getByLabelText(/choice c/i), "Earth");
	await user.type(screen.getByLabelText(/choice d/i), "Mars");
	await user.click(screen.getByRole("radio", { name: /^a$/i }));
}

describe("create and edit MCQ pages", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.localStorage.clear();
	});

	it("renders name, question, four labelled choices, a correct-answer selector, and no author field", () => {
		setCurrentUserId("user-1");
		render(<McqNewPage />);

		expect(screen.getByRole("heading", { name: /create question/i })).toBeTruthy();
		expect(screen.getByLabelText(/^name$/i)).toBeTruthy();
		expect(screen.getByLabelText(/^question$/i)).toBeTruthy();
		expect(screen.getByLabelText(/choice a/i)).toBeTruthy();
		expect(screen.getByLabelText(/choice b/i)).toBeTruthy();
		expect(screen.getByLabelText(/choice c/i)).toBeTruthy();
		expect(screen.getByLabelText(/choice d/i)).toBeTruthy();
		expect(screen.getByRole("radiogroup", { name: /correct answer/i })).toBeTruthy();
		expect(screen.queryByLabelText(/author|created by/i)).toBeNull();
		expect(screen.queryByText(/createdByUserId/i)).toBeNull();
	});

	it("POSTs a valid new MCQ with createdByUserId from the store and navigates to /mcq", async () => {
		setCurrentUserId("user-1");
		const fetchMock = mockFetch(
			async () => new Response(JSON.stringify({ ...planets }), { status: 201 }),
		);
		const user = userEvent.setup();
		render(<McqNewPage />);

		await fillValidCreate(user);
		await user.click(screen.getByRole("button", { name: /save/i }));

		expect(fetchMock).toHaveBeenCalledWith(
			"/api/mcqs",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					name: "Inner planets",
					question: "Which planet is closest to the Sun?",
					createdByUserId: "user-1",
					choices: [
						{ label: "A", body: "Mercury", isCorrect: true },
						{ label: "B", body: "Venus", isCorrect: false },
						{ label: "C", body: "Earth", isCorrect: false },
						{ label: "D", body: "Mars", isCorrect: false },
					],
				}),
			}),
		);
		expect(push).toHaveBeenCalledWith("/mcq");
	});

	it("sends no request and redirects to /login when no user id is stored", async () => {
		const fetchMock = mockFetch(async () => new Response("unused", { status: 200 }));
		render(<McqNewPage />);

		await waitFor(() => {
			expect(replace).toHaveBeenCalledWith("/login");
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("shows an error and sends no request when required fields are missing", async () => {
		setCurrentUserId("user-1");
		const fetchMock = mockFetch(async () => new Response("unused", { status: 201 }));
		const user = userEvent.setup();
		render(<McqNewPage />);

		await user.click(screen.getByRole("button", { name: /save/i }));
		expect((await screen.findByRole("alert")).textContent).toMatch(/required/i);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("keeps the teacher on the page and shows an error on 400 or 500", async () => {
		setCurrentUserId("user-1");
		const user = userEvent.setup();

		mockFetch(
			async () => new Response(JSON.stringify({ error: "Invalid question details" }), { status: 400 }),
		);
		const first = render(<McqNewPage />);
		await fillValidCreate(user);
		await user.click(screen.getByRole("button", { name: /save/i }));
		expect((await screen.findByRole("alert")).textContent).toMatch(/invalid/i);
		expect(push).not.toHaveBeenCalled();
		first.unmount();

		mockFetch(async () => new Response(JSON.stringify({ error: "Unable to create question" }), { status: 500 }));
		render(<McqNewPage />);
		await fillValidCreate(user);
		await user.click(screen.getByRole("button", { name: /save/i }));
		expect((await screen.findByRole("alert")).textContent).toMatch(/unable/i);
		expect(push).not.toHaveBeenCalled();
	});

	it("pre-populates the edit form and selects the stored correct choice", async () => {
		mockFetch(async (url) => {
			if (url === "/api/mcqs/mcq-1") {
				return new Response(JSON.stringify(planets), { status: 200 });
			}
			return new Response("not found", { status: 404 });
		});
		render(<McqEditPage id="mcq-1" />);

		expect(await screen.findByRole("heading", { name: /edit question/i })).toBeTruthy();
		expect(screen.getByLabelText(/^name$/i)).toHaveProperty("value", "Inner planets");
		expect(screen.getByLabelText(/^question$/i)).toHaveProperty(
			"value",
			"Which planet is closest to the Sun?",
		);
		expect(screen.getByLabelText(/choice a/i)).toHaveProperty("value", "Mercury");
		expect(screen.getByLabelText(/choice d/i)).toHaveProperty("value", "Mars");
		expect(screen.getByRole("radio", { name: /^a$/i })).toHaveProperty("checked", true);
	});

	it("sends PUT without createdByUserId and navigates to /mcq on 200", async () => {
		const fetchMock = mockFetch(async (url, init) => {
			if (url === "/api/mcqs/mcq-1" && (!init?.method || init.method === "GET")) {
				return new Response(JSON.stringify(planets), { status: 200 });
			}
			return new Response(JSON.stringify(planets), { status: 200 });
		});
		const user = userEvent.setup();
		render(<McqEditPage id="mcq-1" />);

		await screen.findByDisplayValue("Inner planets");
		await user.click(screen.getByRole("button", { name: /save/i }));

		const putCall = fetchMock.mock.calls.find(([, init]) => init?.method === "PUT");
		expect(putCall?.[0]).toBe("/api/mcqs/mcq-1");
		const body = JSON.parse(String(putCall?.[1]?.body));
		expect(body).not.toHaveProperty("createdByUserId");
		expect(body.choices).toHaveLength(4);
		expect(body.choices.filter((choice: { isCorrect: boolean }) => choice.isCorrect)).toHaveLength(1);
		expect(push).toHaveBeenCalledWith("/mcq");
	});

	it("navigates to /mcq on cancel and sends no request", async () => {
		setCurrentUserId("user-1");
		const fetchMock = mockFetch(async () => new Response("unused", { status: 201 }));
		render(<McqNewPage />);

		const cancel = screen.getByRole("link", { name: /cancel/i });
		expect(cancel.getAttribute("href")).toBe("/mcq");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("shows a not-found message with a link back to /mcq when edit load is 404", async () => {
		mockFetch(async () => new Response(JSON.stringify({ error: "Question not found" }), { status: 404 }));
		render(<McqEditPage id="missing" />);

		expect(await screen.findByText(/not found/i)).toBeTruthy();
		expect(screen.getByRole("link", { name: /back to questions|questions/i }).getAttribute("href")).toBe(
			"/mcq",
		);
		expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
	});
});
