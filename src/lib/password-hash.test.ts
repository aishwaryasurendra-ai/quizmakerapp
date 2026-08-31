import { describe, expect, it } from "vitest";

import { hashPassword } from "@/lib/password-hash";

describe("hashPassword", () => {
	it("returns the SHA-256 hex digest and not the plaintext", async () => {
		const digest = await hashPassword("password");

		expect(digest).toBe(
			"5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8",
		);
		expect(digest).not.toBe("password");
		expect(digest).toMatch(/^[a-f0-9]{64}$/);
	});
});
