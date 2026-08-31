import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { HomeCta } from "@/components/auth/home-cta";

describe("home", () => {
	it("exposes register and login links on home", () => {
		render(<HomeCta />);

		expect(screen.getByRole("link", { name: /register/i }).getAttribute("href")).toBe(
			"/register",
		);
		expect(screen.getByRole("link", { name: /log in/i }).getAttribute("href")).toBe("/login");
	});
});
