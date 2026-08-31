import { describe, expect, it } from "vitest";

describe("POST /api/logout", () => {
	it("returns 200 { ok: true } and does not set cookies or tokens", async () => {
		const { POST } = await import("./route");
		const response = await POST(
			new Request("http://localhost/api/logout", { method: "POST" }),
		);
		const json = await response.json();

		expect(response.status).toBe(200);
		expect(json).toEqual({ ok: true });
		expect(response.headers.get("set-cookie")).toBeNull();
		expect(json).not.toHaveProperty("token");
		expect(json).not.toHaveProperty("accessToken");
	});
});
