import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const getCurrentUserId = vi.hoisted(() => vi.fn(() => "user-1"));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push, replace }),
}));

vi.mock("@/lib/current-user", () => ({
	getCurrentUserId,
}));

import { McqList } from "@/components/mcq/mcq-list";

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

const oceans = {
	...planets,
	id: "mcq-2",
	name: "Oceans",
	question: "Which ocean is the largest?",
	choices: planets.choices.map((choice, index) => ({
		...choice,
		id: `o-${choice.label}`,
		body: ["Pacific", "Atlantic", "Indian", "Arctic"][index],
		isCorrect: index === 0,
	})),
};

function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response> | Response) {
	const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
		const url = typeof input === "string" ? input : input.toString();
		return handler(url, init);
	});
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

function mockList(mcqs: unknown[], status = 200) {
	return mockFetch(async (url, init) => {
		if (url === "/api/mcqs" && (!init?.method || init.method === "GET")) {
			return new Response(JSON.stringify({ mcqs }), { status });
		}
		if (url.startsWith("/api/mcqs/") && init?.method === "DELETE") {
			return new Response(JSON.stringify({ ok: true }), { status: 200 });
		}
		return new Response("not found", { status: 404 });
	});
}

async function openActions(name: string) {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
	return user;
}

describe("McqList", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		getCurrentUserId.mockReturnValue("user-1");
	});

	it("renders a row per MCQ with its name and question text", async () => {
		mockList([planets, oceans]);
		render(<McqList />);

		const table = await screen.findByRole("table");
		expect(within(table).getByText("Inner planets")).toBeTruthy();
		expect(within(table).getByText("Which planet is closest to the Sun?")).toBeTruthy();
		expect(within(table).getByText("Oceans")).toBeTruthy();
		expect(within(table).getByText("Which ocean is the largest?")).toBeTruthy();
		expect(within(table).getAllByRole("row")).toHaveLength(3);
	});

	it("shows the empty state when there are no MCQs, and not the table", async () => {
		mockList([]);
		render(<McqList />);

		expect(await screen.findByText(/no questions yet/i)).toBeTruthy();
		expect(screen.queryByRole("table")).toBeNull();
		expect(screen.getAllByRole("link", { name: /create/i }).length).toBeGreaterThan(0);
	});

	it("shows an error on a failed load rather than the empty state", async () => {
		mockList([], 500);
		render(<McqList />);

		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.queryByText(/no questions yet/i)).toBeNull();
		expect(screen.queryByRole("table")).toBeNull();
	});

	it("opens an actions menu with Edit, Preview, and Delete", async () => {
		mockList([planets]);
		render(<McqList />);

		const trigger = await screen.findByRole("button", { name: "Actions for Inner planets" });
		expect(trigger).toBeTruthy();

		await userEvent.setup().click(trigger);

		expect(await screen.findByRole("menuitem", { name: /edit/i })).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: /preview/i })).toBeTruthy();
		expect(screen.getByRole("menuitem", { name: /delete/i })).toBeTruthy();
	});

	it("previews the name, full question, and labelled choices the author can select", async () => {
		mockList([planets]);
		render(<McqList />);

		const user = await openActions("Inner planets");
		await user.click(await screen.findByRole("menuitem", { name: /preview/i }));

		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText("Inner planets")).toBeTruthy();
		expect(within(dialog).getByText("Which planet is closest to the Sun?")).toBeTruthy();
		expect(within(dialog).getByRole("radio", { name: /A\s+Mercury/i })).toBeTruthy();
		expect(within(dialog).getByRole("radio", { name: /B\s+Venus/i })).toBeTruthy();
		expect(within(dialog).getByRole("radio", { name: /C\s+Earth/i })).toBeTruthy();
		expect(within(dialog).getByRole("radio", { name: /D\s+Mars/i })).toBeTruthy();

		await user.click(within(dialog).getByRole("radio", { name: /B\s+Venus/i }));
		expect(within(dialog).getByRole("alert").textContent).toBe("Incorrect Answer");

		await user.click(within(dialog).getByRole("radio", { name: /A\s+Mercury/i }));
		expect(within(dialog).getByRole("status").textContent).toBe("Correct Answer");
	});

	it("asks for delete confirmation and issues no request when cancelled", async () => {
		const fetchMock = mockList([planets]);
		render(<McqList />);

		const user = await openActions("Inner planets");
		await user.click(await screen.findByRole("menuitem", { name: /delete/i }));

		const dialog = await screen.findByRole("dialog");
		expect(within(dialog).getByText(/inner planets/i)).toBeTruthy();
		expect(within(dialog).getByText(/choices/i)).toBeTruthy();

		await user.click(within(dialog).getByRole("button", { name: /cancel/i }));

		expect(screen.queryByRole("dialog")).toBeNull();
		expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
		expect(await screen.findByText("Inner planets")).toBeTruthy();
	});

	it("sends DELETE /api/mcqs/[id] on confirm and removes the row", async () => {
		const fetchMock = mockList([planets]);
		render(<McqList />);

		const user = await openActions("Inner planets");
		await user.click(await screen.findByRole("menuitem", { name: /delete/i }));
		await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /delete/i }));

		expect(fetchMock).toHaveBeenCalledWith(
			"/api/mcqs/mcq-1",
			expect.objectContaining({ method: "DELETE" }),
		);
		expect(screen.queryByText("Inner planets")).toBeNull();
		expect(await screen.findByText(/no questions yet/i)).toBeTruthy();
	});

	it("sends a visitor without a stored user id to login and does not open Preview", async () => {
		getCurrentUserId.mockReturnValue(null);
		const fetchMock = mockList([planets]);
		render(<McqList />);

		const user = await openActions("Inner planets");
		await user.click(await screen.findByRole("menuitem", { name: /preview/i }));

		expect(replace).toHaveBeenCalledWith("/login");
		expect(screen.queryByRole("dialog")).toBeNull();
		expect(
			fetchMock.mock.calls.some(([url, init]) => {
				return String(url).includes("/attempts") || init?.method === "POST";
			}),
		).toBe(false);
	});

	it("navigates to the create and edit routes", async () => {
		mockList([planets]);
		render(<McqList />);

		const create = await screen.findByRole("link", { name: /create/i });
		expect(create.getAttribute("href")).toBe("/mcq/new");

		const user = await openActions("Inner planets");
		await user.click(await screen.findByRole("menuitem", { name: /edit/i }));
		expect(push).toHaveBeenCalledWith("/mcq/mcq-1/edit");
	});
});
