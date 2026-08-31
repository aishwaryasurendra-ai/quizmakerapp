import { beforeEach, describe, expect, it } from "vitest";

import { clearCurrentUserId, getCurrentUserId, setCurrentUserId } from "@/lib/current-user";

describe("current user store", () => {
	beforeEach(() => {
		window.localStorage.clear();
	});

	it("round-trips a user id, returns null when nothing is stored, and clears on demand", () => {
		expect(getCurrentUserId()).toBeNull();

		setCurrentUserId("user-1");
		expect(getCurrentUserId()).toBe("user-1");

		clearCurrentUserId();
		expect(getCurrentUserId()).toBeNull();
	});
});
