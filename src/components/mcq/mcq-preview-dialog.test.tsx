import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { McqPreviewDialog } from "@/components/mcq/mcq-preview-dialog";
import type { Mcq } from "@/lib/services/mcqs";

const planets: Mcq = {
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

function mockFetch(status = 201, body: unknown = { id: "att-1" }) {
	const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

describe("McqPreviewDialog", () => {
	beforeEach(() => {
		vi.unstubAllGlobals();
	});

	it("shows the Correct badge and has no Submit for the author", () => {
		render(<McqPreviewDialog mcq={planets} currentUserId="user-1" onClose={vi.fn()} />);

		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByText(/^correct$/i)).toBeTruthy();
		expect(within(dialog).queryByRole("button", { name: /submit/i })).toBeNull();
		expect(within(dialog).queryByRole("radio")).toBeNull();
	});

	it("hides the Correct badge, shows Submit and Cancel, and does not POST on open", () => {
		const fetchMock = mockFetch();
		render(<McqPreviewDialog mcq={planets} currentUserId="user-2" onClose={vi.fn()} />);

		const dialog = screen.getByRole("dialog");
		expect(within(dialog).getByRole("radio", { name: /A\s+Mercury/i })).toBeTruthy();
		expect(within(dialog).getByRole("radio", { name: /B\s+Venus/i })).toBeTruthy();
		expect(within(dialog).getByRole("button", { name: /submit/i })).toBeTruthy();
		expect(within(dialog).getByRole("button", { name: /cancel/i })).toBeTruthy();
		expect(within(dialog).queryByText(/^correct$/i)).toBeNull();
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("shows Incorrect answer on a wrong pick and does not enable Submit or send a request", async () => {
		const fetchMock = mockFetch();
		const user = userEvent.setup();
		render(<McqPreviewDialog mcq={planets} currentUserId="user-2" onClose={vi.fn()} />);

		await user.click(screen.getByRole("radio", { name: /B\s+Venus/i }));

		expect(screen.getByRole("alert").textContent).toBe("Incorrect answer");
		expect(screen.getByRole("button", { name: /submit/i })).toHaveProperty("disabled", true);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("clears the error and enables Submit after changing from a wrong choice to the correct one", async () => {
		const user = userEvent.setup();
		render(<McqPreviewDialog mcq={planets} currentUserId="user-2" onClose={vi.fn()} />);

		await user.click(screen.getByRole("radio", { name: /B\s+Venus/i }));
		expect(screen.getByRole("alert").textContent).toBe("Incorrect answer");
		expect(screen.getByRole("button", { name: /submit/i })).toHaveProperty("disabled", true);

		await user.click(screen.getByRole("radio", { name: /A\s+Mercury/i }));
		expect(screen.getByRole("radio", { name: /A\s+Mercury/i })).toHaveProperty("checked", true);
		expect(screen.queryByRole("alert")).toBeNull();
		expect(screen.getByRole("button", { name: /submit/i })).toHaveProperty("disabled", false);
	});

	it("POSTs the selected choice and user id, then closes on 201", async () => {
		const fetchMock = mockFetch();
		const onClose = vi.fn();
		const user = userEvent.setup();
		render(<McqPreviewDialog mcq={planets} currentUserId="user-2" onClose={onClose} />);

		await user.click(screen.getByRole("radio", { name: /A\s+Mercury/i }));
		await user.click(screen.getByRole("button", { name: /submit/i }));

		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("/api/mcqs/mcq-1/attempts");
		expect(init.method).toBe("POST");
		expect(JSON.parse(String(init.body))).toEqual({ choiceId: "c-a", userId: "user-2" });
		expect(onClose).toHaveBeenCalled();
	});

	it("closes without a request when Cancel is clicked", async () => {
		const fetchMock = mockFetch();
		const onClose = vi.fn();
		const user = userEvent.setup();
		render(<McqPreviewDialog mcq={planets} currentUserId="user-2" onClose={onClose} />);

		await user.click(screen.getByRole("radio", { name: /B\s+Venus/i }));
		await user.click(screen.getByRole("button", { name: /cancel/i }));

		expect(onClose).toHaveBeenCalled();
		expect(fetchMock).not.toHaveBeenCalled();
	});
});
