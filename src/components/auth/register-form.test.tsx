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
import { RegisterForm } from "@/components/auth/register-form";

describe("RegisterForm", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		hashPassword.mockResolvedValue("client-hash");
		window.localStorage.clear();
	});

	it("hashes the password, POSTs to /api/register, and navigates to /mcq on 201", async () => {
		const user = userEvent.setup();
		const fetchMock = vi.fn(async () =>
			new Response(JSON.stringify({ id: "user-1" }), { status: 201 }),
		);
		vi.stubGlobal("fetch", fetchMock);

		render(<RegisterForm />);

		await user.type(screen.getByLabelText(/first name/i), "Ada");
		await user.type(screen.getByLabelText(/last name/i), "Lovelace");
		await user.type(screen.getByLabelText(/^username$/i), "ada@school.edu");
		await user.type(screen.getByLabelText(/^email$/i), "ada@school.edu");
		await user.type(screen.getByLabelText(/^password$/i), "secret-password");
		await user.click(screen.getByRole("button", { name: /register/i }));

		expect(hashPassword).toHaveBeenCalledWith("secret-password");
		expect(fetchMock).toHaveBeenCalledWith(
			"/api/register",
			expect.objectContaining({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					firstName: "Ada",
					lastName: "Lovelace",
					username: "ada@school.edu",
					email: "ada@school.edu",
					passwordHash: "client-hash",
				}),
			}),
		);
		expect(JSON.stringify(fetchMock.mock.calls[0][1])).not.toContain("secret-password");
		expect(push).toHaveBeenCalledWith("/mcq");
		expect(getCurrentUserId()).toBe("user-1");
	});

	it("stays on the page and shows an error on 409", async () => {
		const user = userEvent.setup();
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(JSON.stringify({ error: "Username or email already taken" }), {
						status: 409,
					}),
			),
		);

		render(<RegisterForm />);

		await user.type(screen.getByLabelText(/first name/i), "Ada");
		await user.type(screen.getByLabelText(/last name/i), "Lovelace");
		await user.type(screen.getByLabelText(/^username$/i), "ada");
		await user.type(screen.getByLabelText(/^email$/i), "ada@school.edu");
		await user.type(screen.getByLabelText(/^password$/i), "secret");
		await user.click(screen.getByRole("button", { name: /register/i }));

		expect((await screen.findByRole("alert")).textContent).toMatch(/already taken/i);
		expect(push).not.toHaveBeenCalled();
	});
});
