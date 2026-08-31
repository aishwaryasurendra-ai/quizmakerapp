import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push }),
}));

import { getCurrentUserId, setCurrentUserId } from "@/lib/current-user";
import { LogoutButton } from "@/components/auth/logout-button";

describe("LogoutButton", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.localStorage.clear();
	});

	it("clears the stored user id, POSTs /api/logout, then navigates to /login", async () => {
		setCurrentUserId("user-1");
		const user = userEvent.setup();
		const fetchMock = vi.fn(
			async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
		);
		vi.stubGlobal("fetch", fetchMock);

		render(<LogoutButton />);
		await user.click(screen.getByRole("button", { name: /log out/i }));

		expect(getCurrentUserId()).toBeNull();
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/logout",
			expect.objectContaining({ method: "POST" }),
		);
		expect(push).toHaveBeenCalledWith("/login");
	});
});
