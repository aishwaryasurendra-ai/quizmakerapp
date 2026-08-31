import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
	useRouter: () => ({ push: vi.fn() }),
}));

import { HomeCta } from "@/components/auth/home-cta";
import { McqStub } from "@/components/auth/mcq-stub";

describe("home and stub MCQ", () => {
	it("exposes register and login links on home", () => {
		render(<HomeCta />);

		expect(screen.getByRole("link", { name: /register/i }).getAttribute("href")).toBe(
			"/register",
		);
		expect(screen.getByRole("link", { name: /log in/i }).getAttribute("href")).toBe("/login");
	});

	it("states that question authoring is not built yet", () => {
		render(<McqStub />);

		expect(screen.getByText(/not built yet/i)).toBeTruthy();
		expect(screen.getByRole("button", { name: /log out/i })).toBeTruthy();
	});
});
