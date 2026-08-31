import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
const hashPassword = vi.hoisted(() => vi.fn(async () => "client-hash"));

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push }),
}));

vi.mock("@/lib/password-hash", () => ({
	hashPassword,
}));

import { getCurrentUserId } from "@/lib/current-user";
import { LoginForm } from "@/components/auth/login-form";

describe("LoginForm", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		window.localStorage.clear();
	});

	it("hashes the password, POSTs to /api/login, and navigates to /mcq on 200", async () => {
		const user = userEvent.setup();
		const fetchMock = vi.fn(
			async () => new Response(JSON.stringify({ id: "user-1" }), { status: 200 }),
		);
		vi.stubGlobal("fetch", fetchMock);

		render(<LoginForm />);

		await user.type(screen.getByLabelText(/username or email/i), "ada");
		await user.type(screen.getByLabelText(/^password$/i), "secret-password");
		await user.click(screen.getByRole("button", { name: /log in/i }));

		expect(hashPassword).toHaveBeenCalledWith("secret-password");
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/login",
			expect.objectContaining({
				method: "POST",
				body: JSON.stringify({
					identifier: "ada",
					passwordHash: "client-hash",
				}),
			}),
		);
		expect(push).toHaveBeenCalledWith("/mcq");
		expect(getCurrentUserId()).toBe("user-1");
	});

	it("shows a generic error on 401 and does not navigate", async () => {
		const user = userEvent.setup();
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(JSON.stringify({ error: "Invalid username, email, or password" }), {
						status: 401,
					}),
			),
		);

		render(<LoginForm />);

		await user.type(screen.getByLabelText(/username or email/i), "ada");
		await user.type(screen.getByLabelText(/^password$/i), "wrong");
		await user.click(screen.getByRole("button", { name: /log in/i }));

		expect((await screen.findByRole("alert")).textContent).toMatch(/invalid/i);
		expect(push).not.toHaveBeenCalled();
	});
});
